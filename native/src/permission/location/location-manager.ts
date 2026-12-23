import type { LocationBridge, LocationPermission, LocationResult, LocationUpdate } from "@pungdung/bridge-contract";

type LocationObject = {
  timestamp: number;
  coords: { latitude: number; longitude: number; accuracy: number | null };
};
type LocationOptions = { accuracy: number; mayShowUserSettingsDialog: boolean };
type LocationSubscription = { remove: () => void };
type Permission = Omit<LocationPermission, "servicesEnabled"> & { granted: boolean };
type LocationModule = {
  Accuracy: { High: number };
  hasServicesEnabledAsync(): Promise<boolean>;
  getForegroundPermissionsAsync(): Promise<Permission>;
  requestForegroundPermissionsAsync(): Promise<Permission>;
  getCurrentPositionAsync(options: LocationOptions): Promise<LocationObject>;
  watchPositionAsync(
    options: LocationOptions,
    receive: (value: LocationObject) => void,
    onError: () => void
  ): Promise<LocationSubscription>;
};

function gpsOptions(location: LocationModule): LocationOptions {
  return { accuracy: location.Accuracy.High, mayShowUserSettingsDialog: false };
}

function position({ coords: { latitude, longitude } }: LocationObject): LocationResult {
  return { ok: true, position: { latitude, longitude } };
}

const MAX_LOCATION_AGE_MS = 5000;
const MAX_HOME_ACCURACY_METERS = 100;
const unavailable: LocationResult = { ok: false, reason: "unavailable" };

export function createLocationManager(loadLocationModule: () => Promise<LocationModule>) {
  async function permission(requestFrom?: number): Promise<LocationPermission> {
    const location = await loadLocationModule();
    const servicesEnabled = await location.hasServicesEnabledAsync();
    let state = await location.getForegroundPermissionsAsync();
    if (requestFrom !== undefined && screen?.id === requestFrom && servicesEnabled && !state.granted && state.canAskAgain) {
      state = await location.requestForegroundPermissionsAsync();
    }
    return { status: state.status, canAskAgain: state.canAskAgain, servicesEnabled };
  }

  let screen: {
    id: number;
    send: (update: LocationUpdate) => void;
    path: (() => string) | undefined;
    initial?: Promise<LocationResult>;
  } | undefined;
  let homeFix: { timestamp: number; result: LocationResult } | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;

  function clearHomeFix() {
    clearTimeout(expiry);
    homeFix = undefined;
  }

  function rememberHomeFix({ timestamp, coords }: LocationObject, result: LocationResult) {
    const age = Date.now() - timestamp;
    const recent = age >= 0 && age < MAX_LOCATION_AGE_MS;
    const accurate = coords.accuracy !== null && coords.accuracy > 0 && coords.accuracy <= MAX_HOME_ACCURACY_METERS;
    if (!recent || !accurate) return;
    clearHomeFix();
    homeFix = { timestamp, result };
    expiry = setTimeout(clearHomeFix, MAX_LOCATION_AGE_MS - age);
  }

  let watch: { id: number; subscription?: LocationSubscription } | undefined;
  let prompt: Promise<LocationPermission> | undefined;

  function stop() {
    const previous = watch;
    watch = undefined;
    previous?.subscription?.remove();
  }

  const methods: LocationBridge = {
    getLocationPermission: () => permission(),
    async requestLocationPermission(id) {
      if (!screen || screen.id !== id) throw new Error("비활성 화면입니다.");
      delete screen.initial;
      prompt ??= permission(id).finally(() => { prompt = undefined; });
      return prompt;
    },
    async getCurrentLocation(id) {
      if (!screen || screen.id !== id) return unavailable;
      const initial = screen.initial;
      delete screen.initial;
      const home = homeFix;
      clearHomeFix();
      const state = await permission();
      if (screen?.id !== id) return unavailable;
      if (!state.servicesEnabled) return { ok: false, reason: "disabled" };
      if (state.status !== "granted") return { ok: false, reason: "denied" };
      if (initial && screen.path?.() === "/lightning") {
        const result = await initial;
        if (screen?.id !== id || screen.path?.() !== "/lightning") return unavailable;
        return result;
      }
      if (home && screen.path?.() === "/lightning") {
        const age = Date.now() - home.timestamp;
        if (age >= 0 && age < MAX_LOCATION_AGE_MS) return home.result;
      }
      const location = await loadLocationModule();
      if (!screen || screen.id !== id) return unavailable;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const fix = await Promise.race([
          location.getCurrentPositionAsync(gpsOptions(location)),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), 5000);
          }),
        ]);
        if (screen?.id !== id) return unavailable;
        if (!fix) return { ok: false, reason: "timeout" };
        const result = position(fix);
        if (screen.path?.() === "/home") rememberHomeFix(fix, result);
        return result;
      } catch {
        return unavailable;
      } finally {
        clearTimeout(timer);
      }
    },
    async startLocationWatch(id, watchId) {
      if (!screen || screen.id !== id || !Number.isSafeInteger(watchId)) return false;
      const owner = screen;
      stop();
      const next = { id: watchId };
      watch = next;
      const send = (result: LocationResult) => {
        if (watch === next && screen === owner) owner.send({ activation: id, watchId, result });
      };
      try {
        const state = await permission();
        const location = await loadLocationModule();
        if (watch !== next) return false;
        if (!state.servicesEnabled || state.status !== "granted") {
          stop();
          return false;
        }
        const subscription = await location.watchPositionAsync(
          gpsOptions(location),
          (value) => send(position(value)),
          () => send(unavailable)
        );
        if (watch !== next) {
          subscription.remove();
          return false;
        }
        watch.subscription = subscription;
        return true;
      } catch {
        if (watch === next) stop();
        return false;
      }
    },
    async stopLocationWatch(id, watchId) {
      if (screen?.id === id && watch?.id === watchId) stop();
    },
  };

  return {
    methods,
    activate(id: number, send: (update: LocationUpdate) => void, path?: () => string) {
      stop();
      // 새 탭의 focus가 기존 탭의 blur보다 먼저 올 수도 있다.
      if (path?.() !== "/lightning" || (screen && screen.path?.() !== "/home")) clearHomeFix();
      screen = { id, send, path };
    },
    prepareLightningLocation(id: number) {
      if (!screen || screen.id !== id || screen.path?.() !== "/lightning" || homeFix || screen.initial) return;
      // 첫 브리지 호출이 웹뷰의 로딩 중에 시작한 측정 결과를 한 번만 가져간다.
      const initial = methods.getCurrentLocation(id).catch(() => unavailable);
      screen.initial = initial;
      setTimeout(() => {
        if (screen?.id === id && screen.initial === initial) delete screen.initial;
      }, MAX_LOCATION_AGE_MS);
    },
    deactivate(id: number | null, reason?: "blur") {
      if (!screen || screen.id !== id) return;
      if (reason !== "blur" || screen.path?.() !== "/home") clearHomeFix();
      screen = undefined;
      stop();
    },
  };
}
