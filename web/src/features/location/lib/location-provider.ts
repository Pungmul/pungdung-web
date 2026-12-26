import { throttle } from "lodash";
import { APP_ACTIVE_EVENT, LOCATION_EVENT, type LocationFailure, type LocationUpdate } from "@pungdung/bridge-contract";

import { getNativeLocationBridge } from "@/shared/lib/native-app-info";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

import { isFiniteLatLng } from "./is-finite-lat-lng";
import { hasLocationConsent } from "../consent/consent";
import type { LocationType } from "../types";

export function locationBridge() {
  return getRuntimeEnvironment() === "webview" ? getNativeLocationBridge() : null;
}

export function locationError(reason: LocationFailure) {
  const code = reason === "denied" ? 1 : reason === "timeout" ? 3 : 2;
  return { code, message: reason, reason };
}

// 웹이 먼저 준비되면 RN의 첫 화면 활성화 이벤트까지 단건 조회를 보류한다.
function waitForActivation(): Promise<number> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener(APP_ACTIVE_EVENT, onActive);
      reject(locationError("unavailable"));
    }, 2000);

    function onActive() {
      const id = window.__pungdungActivation;
      if (!id) return;
      window.clearTimeout(timer);
      window.removeEventListener(APP_ACTIVE_EVENT, onActive);
      resolve(id);
    }

    window.addEventListener(APP_ACTIVE_EVENT, onActive);
  });
}

export async function readPosition(requestPermission: boolean): Promise<LocationType> {
  const initialActivation = window.__pungdungActivation;
  const bridge = await locationBridge();
  if (!hasLocationConsent()) throw locationError("denied");
  if (!bridge) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Geolocation is not supported by this browser."));
      navigator.geolocation.getCurrentPosition(
        ({ coords: { latitude, longitude } }) => resolve({ latitude, longitude }),
        reject,
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
      );
    });
  }
  const activation = initialActivation || window.__pungdungActivation || await waitForActivation();
  if (!hasLocationConsent() || activation !== window.__pungdungActivation) throw locationError("unavailable");
  if (requestPermission) {
    const state = await bridge.requestLocationPermission(activation);
    if (!state.servicesEnabled) throw locationError("disabled");
    if (state.status !== "granted") throw locationError("denied");
  }
  if (!hasLocationConsent() || activation !== window.__pungdungActivation) throw locationError("unavailable");
  const result = await bridge.getCurrentLocation(activation);
  if (!result.ok) throw locationError(result.reason);
  if (window.__pungdungActivation !== activation || !isFiniteLatLng(result.position)) {
    throw locationError("unavailable");
  }
  return result.position;
}

let nextWatchId = 0;

export function watchLocation(
  onPosition: (value: LocationType) => void,
  onError: (error: Pick<GeolocationPositionError, "code" | "message">) => void,
  onWatching: (watching: boolean) => void
) {
  let generation = 0;
  let cleanup: (() => void) | undefined;
  const update = throttle((position: LocationType, activation?: number) => {
    if (activation === undefined || activation === window.__pungdungActivation) onPosition(position);
  }, 10000);

  function clear() {
    generation++;
    cleanup?.();
    cleanup = undefined;
    update.cancel();
    onWatching(false);
  }

  async function start() {
    clear();
    const current = generation;
    try {
      const bridge = await locationBridge();
      if (current !== generation || !hasLocationConsent()) return;
      if (!bridge) {
        const status = await navigator.permissions?.query({ name: "geolocation" });
        if (current !== generation || status?.state !== "granted" || !navigator.geolocation) return;
        const id = navigator.geolocation.watchPosition(
          ({ coords: { latitude, longitude } }) => {
            if (current === generation) update({ latitude, longitude });
          },
          (error) => { if (current === generation) onError(error); },
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
        );
        cleanup = () => navigator.geolocation.clearWatch(id);
        onWatching(true);
        return;
      }

      const activation = window.__pungdungActivation;
      if (!activation) return;
      const watchId = ++nextWatchId;
      function receive(event: Event) {
        const detail = (event as CustomEvent<LocationUpdate>).detail;
        if (window.__pungdungActivation !== activation || detail?.activation !== activation || detail.watchId !== watchId) return;
        const result = detail.result;
        if (!result.ok) onError(locationError(result.reason));
        else if (isFiniteLatLng(result.position)) update(result.position, activation);
      }
      window.addEventListener(LOCATION_EVENT, receive);
      cleanup = () => {
        window.removeEventListener(LOCATION_EVENT, receive);
        void bridge.stopLocationWatch(activation, watchId).catch(() => {});
      };
      const started = await bridge.startLocationWatch(activation, watchId);
      if (current !== generation) return;
      if (started) onWatching(true);
      else clear();
    } catch {
      if (current !== generation) return;
      clear();
      onError(locationError("unavailable"));
    }
  }

  void start();
  window.addEventListener(APP_ACTIVE_EVENT, start);
  return () => {
    window.removeEventListener(APP_ACTIVE_EVENT, start);
    clear();
  };
}
