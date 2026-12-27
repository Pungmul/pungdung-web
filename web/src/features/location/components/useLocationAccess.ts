import { useEffect, useRef, useState } from "react";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { usePageSignal } from "@/shared/hooks/usePageSignal";
import { openNativeAppSettings } from "@/shared/lib/native-app-info";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";
import { Alert } from "@/shared/store";

import { getBrowserLocationPermission, getLocationPermissionGuide } from "./browserLocationPermission";
import { hasLocationConsent, refreshConsent, requestLocationConsent, saveLocationPaused, useLocationConsent } from "../consent/consent";
import { locationBridge } from "../lib/location-provider";
import { getGeolocationUserMessage } from "../services/get-geolocation-user-message";
import { locationStore } from "../store/locationStore";

type Access = "unknown" | "granted" | "browser" | "blocked" | "request" | "settings" | "manual" | "disabled" | "retry";

export function useLocationAccess(
  onAllowed?: () => void | Promise<void>,
  source: "button" | "setting" = "button"
) {
  const setting = source === "setting";
  const getPageSignal = usePageSignal();
  const enabled = useLocationConsent((state) => state.agreed && !state.paused);
  const [access, setAccess] = useState<Access>("unknown");
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const browserDenied = useRef(false);
  const returning = useRef(false);
  const notifyAllowed = useRef(onAllowed);

  useEffect(() => {
    notifyAllowed.current = onAllowed;
  }, [onAllowed]);

  useEffect(() => {
    let current = 0;
    let status: PermissionStatus | undefined;
    const updateBrowser = () => {
      if (setting && status?.state === "prompt") {
        setAccess("request");
        return;
      }
      setAccess(status?.state === "denied" ? "blocked" : "browser");
    };

    async function refresh(event?: Event) {
      const id = ++current;
      try {
        const bridge = await locationBridge();
        if (id !== current) return;
        if (!bridge) {
          const permission = await getBrowserLocationPermission();
          if (id !== current) return;
          status?.removeEventListener("change", updateBrowser);
          status = permission;
          updateBrowser();
          status?.addEventListener("change", updateBrowser);
          return;
        }

        const state = await bridge.getLocationPermission();
        if (id !== current) return;
        const fromSettings = event !== undefined && returning.current;
        if (fromSettings) returning.current = false;
        if (!state.servicesEnabled) {
          setAccess("disabled");
          return;
        }
        if (state.status !== "granted") {
          const blocked = state.status === "denied" && !state.canAskAgain;
          if (!blocked) {
            setAccess("request");
            return;
          }
          setAccess(bridge.supportsAppSettings ? "settings" : "manual");
          setNotice(null);
          return;
        }

        setNotice(null);
        setAccess("granted");
        if (!fromSettings) return;
        try {
          await locationStore.getState().requestGpsPosition(false);
          if (id === current) await notifyAllowed.current?.();
        } catch (error) {
          if (id !== current) return;
          setAccess("retry");
          setNotice(getGeolocationUserMessage(error) ?? "위치를 갱신하지 못했습니다.");
        }
      } catch {
        if (id === current) setAccess("browser");
      }
    }

    const refreshBrowser = () => {
      if (getRuntimeEnvironment() !== "webview") void refresh();
    };
    if (setting) window.addEventListener("focus", refreshBrowser);
    void refresh();
    window.addEventListener(APP_ACTIVE_EVENT, refresh);
    return () => {
      current++;
      window.removeEventListener("focus", refreshBrowser);
      window.removeEventListener(APP_ACTIVE_EVENT, refresh);
      status?.removeEventListener("change", updateBrowser);
    };
  }, [revision, setting]);

  async function openSettings() {
    setBusy(true);
    returning.current = !setting;
    try {
      const result = await openNativeAppSettings();
      if (result !== "done") {
        returning.current = false;
        setNotice("앱 설정을 열 수 없습니다. 기기 설정에서 풍덩의 위치 권한을 허용해 주세요.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function allow() {
    const signal = getPageSignal();
    if (busy || !signal || signal.aborted) return;
    const consent = useLocationConsent.getState();
    setNotice(null);
    if (setting && (!(await requestLocationConsent("use", signal)) || signal.aborted)) return;

    if (getRuntimeEnvironment() !== "webview") {
      const permission = await getBrowserLocationPermission();
      if (signal.aborted) return;
      const blocked = permission?.state === "denied" || (!permission && browserDenied.current);
      browserDenied.current = false;
      if (blocked) {
        setAccess("blocked");
        Alert.alert({
          title: "위치 접근 권한이 필요해요",
          message: getLocationPermissionGuide(),
          subMessage: setting
            ? "권한을 변경한 뒤 위치 권한 설정 화면으로 돌아와 주세요."
            : "설정을 변경한 뒤 ‘내 위치 사용’을 다시 눌러 주세요.",
        });
        return;
      }
      if (setting && (permission?.state === "granted" || (!permission && !navigator.geolocation))) {
        setAccess("browser");
        return;
      }
    }
    if (!setting) {
      if (consent !== useLocationConsent.getState() || consent.prompt) return;
      if (consent.username && consent.paused && hasLocationConsent()) {
        if (!saveLocationPaused(consent.username, false)) {
          setNotice("위치 설정을 저장하지 못했어요. 브라우저 저장 설정을 확인해 주세요.");
          return;
        }
        refreshConsent(consent.username);
      } else if (!(await requestLocationConsent("reconfirm", signal)) || signal.aborted) {
        return;
      }
    }
    if (setting && access === "granted") return;
    if (access === "settings") {
      Alert.confirm({
        title: "위치 권한이 필요해요",
        message: "주변 번개를 확인하려면 설정에서 위치 접근을 허용해 주세요.",
        confirmText: "설정으로 이동",
        cancelText: "취소",
        onConfirm: () => void openSettings(),
      });
      return;
    }
    if (access === "disabled" || access === "manual") {
      const message = access === "disabled" ? "기기의 위치 서비스를 켜 주세요." : "기기 설정에서 풍덩의 위치 권한을 허용해 주세요.";
      if (setting) Alert.alert({ title: "위치 접근 권한이 필요해요", message });
      else setNotice(message);
      return;
    }
    setBusy(true);
    try {
      if (setting && getRuntimeEnvironment() === "webview") {
        const bridge = await locationBridge();
        const activation = window.__pungdungActivation;
        if (signal.aborted) return;
        if (bridge && activation) {
          await bridge.requestLocationPermission(activation);
          if (!signal.aborted) setRevision((value) => value + 1);
          return;
        }
      }
      await locationStore.getState().requestGpsPosition(access !== "retry");
      if (signal.aborted) return;
      await onAllowed?.();
      setAccess("granted");
    } catch (error) {
      if (signal.aborted) return;
      if (error && typeof error === "object" && "code" in error && !("reason" in error) && error.code === 1) {
        browserDenied.current = true;
        setAccess("blocked");
        return;
      }
      const denied = error && typeof error === "object" && "reason" in error && error.reason === "denied";
      if (!denied) setNotice(getGeolocationUserMessage(error) ?? "현재 위치를 확인할 수 없습니다.");
      if (error && typeof error === "object" && "reason" in error &&
          (error.reason === "timeout" || error.reason === "unavailable")) {
        setAccess("retry");
      } else {
        setRevision((value) => value + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  return { access, enabled, busy, notice, allow };
}
