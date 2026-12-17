"use client";

import {
  APP_SNAPSHOT_VERSION,
  type AppBridge,
  type AppInfo,
  type AppSnapshot,
  AUTH_SNAPSHOT_VERSION,
  BOARD_LAYOUT_VERSION,
  type BoardLayouts,
  DEVICE_ACTION_VERSION,
  type MapDestination,
  SAVE_IMAGE_VERSION,
  type SaveImageResult,
  type ShareContent,
  type ThemePreference,
  TOAST_VERSION,
  type ToastCommand,
} from "@pungdung/bridge-contract";
import { linkBridge } from "@webview-bridge/web";

export type AppInfoResult =
  | { status: "available"; info: AppInfo }
  | { status: "unavailable" }
  | { status: "failed" };

let appBridge: ReturnType<typeof linkBridge<AppBridge>> | undefined;
let toastSupported: boolean | undefined;

async function getReadyBridge() {
  appBridge ??= linkBridge<AppBridge>({ timeout: 2000, throwOnError: true });
  const deadline = Date.now() + 2000;
  while (!appBridge.isWebViewBridgeAvailable && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return appBridge.isWebViewBridgeAvailable ? { bridge: appBridge } : null;
}

export async function getNativeAppInfo(): Promise<AppInfoResult> {
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) {
    return { status: "unavailable" };
  }

  try {
    const ready = await getReadyBridge();
    if (!ready) {
      return { status: "failed" };
    }
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("getAppInfo")) {
      return { status: "unavailable" };
    }
    const info = await bridge.getAppInfo();
    toastSupported = info.bridgeVersion >= TOAST_VERSION && info.capabilities?.toast === true;
    return { status: "available", info };
  } catch {
    return { status: "failed" };
  }
}

export async function sendNativeToast(command: ToastCommand): Promise<boolean> {
  const activation = window.__pungdungActivation;
  // 세션 동기화에서 확인한 지원 여부를 재사용해 뒤로 가기 전에 바로 전달한다.
  if (toastSupported === undefined) await getNativeAppInfo();
  if (!toastSupported || !appBridge?.isNativeMethodAvailable("updateToast")) return false;
  if (!activation || activation !== window.__pungdungActivation) return true;
  await appBridge.updateToast(activation, command);
  return true;
}

function screenArgs(activation?: number): [] | [number] {
  if (activation !== window.__pungdungActivation || activation === 0) throw new Error("비활성 화면");
  return activation === undefined ? [] : [activation];
}

export async function openNativeUrl(href: string): Promise<"done" | "unavailable" | "failed"> {
  const activation = typeof window !== "undefined" ? window.__pungdungActivation : undefined;
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("openUrl")) return "unavailable";
    await bridge.openUrl(href, ...screenArgs(activation));
    return "done";
  } catch {
    return "failed";
  }
}

export async function goBackInNative(): Promise<"done" | "unavailable" | "failed"> {
  const activation = typeof window !== "undefined" ? window.__pungdungActivation : undefined;
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("goBack")) return "unavailable";
    if (await bridge.goBack(...screenArgs(activation)) === false) return "unavailable";
    return "done";
  } catch {
    return "failed";
  }
}

export async function replaceNativeUrl(href: string): Promise<"done" | "unavailable" | "failed"> {
  const activation = typeof window !== "undefined" ? window.__pungdungActivation : undefined;
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("replaceUrl")) return "unavailable";
    await bridge.replaceUrl(href, ...screenArgs(activation));
    return "done";
  } catch {
    return "failed";
  }
}

export async function syncNativeSession(activation: number, snapshot: AppSnapshot) {
  const result = await getNativeAppInfo();
  if (result.status !== "available" || result.info.bridgeVersion < AUTH_SNAPSHOT_VERSION) return;
  if (result.info.bridgeVersion >= APP_SNAPSHOT_VERSION && appBridge?.isNativeMethodAvailable("syncAppSnapshot")) {
    await appBridge.syncAppSnapshot(activation, snapshot);
  } else if (appBridge?.isNativeMethodAvailable("syncAuthSnapshot")) {
    await appBridge.syncAuthSnapshot(activation, snapshot.auth);
  }
}

export async function openNativeAppSettings(): Promise<"done" | "unavailable" | "failed"> {
  const activation = typeof window !== "undefined" ? window.__pungdungActivation : undefined;
  const result = await getNativeAppInfo();
  if (result.status !== "available") return result.status;
  if (!result.info.capabilities.appSettings) return "unavailable";
  try {
    const bridge = getPermissionBridge();
    if (!bridge.isNativeMethodAvailable("openAppSettings")) return "unavailable";
    await bridge.openAppSettings(...screenArgs(activation));
    return "done";
  } catch {
    return "failed";
  }
}

let permissionBridge: ReturnType<typeof linkBridge<AppBridge>> | undefined;

// OS 권한 응답은 화면 이동 브리지의 2초 제한보다 오래 걸릴 수 있다.
function getPermissionBridge() {
  permissionBridge ??= linkBridge<AppBridge>({ timeout: 60000, throwOnError: true });
  return permissionBridge;
}

type DeviceAction = { kind: "map"; destination: MapDestination } | ShareContent;

export async function runDeviceAction(action: DeviceAction): Promise<"done" | "unavailable" | "failed"> {
  if (typeof window === "undefined" || !window.ReactNativeWebView) return "unavailable";
  const activation = window.__pungdungActivation;
  const result = await getNativeAppInfo();
  if (result.status !== "available") return result.status;
  const capability = action.kind === "map" ? "openMap" : action.kind === "link" ? "shareLink" : "shareFile";
  if (result.info.bridgeVersion < DEVICE_ACTION_VERSION || !result.info.capabilities[capability]) return "unavailable";
  if (!activation || activation !== window.__pungdungActivation) return "failed";
  try {
    const bridge = getPermissionBridge();
    if (action.kind === "map") {
      if (!bridge.isNativeMethodAvailable("openMap")) return "failed";
      await bridge.openMap(activation, action.destination);
    } else {
      if (!bridge.isNativeMethodAvailable("share")) return "failed";
      await bridge.share(activation, action);
    }
    return "done";
  } catch {
    return "failed";
  }
}

export async function saveNativeImage(url: string): Promise<SaveImageResult | "unavailable"> {
  const activation = window.__pungdungActivation;
  const result = await getNativeAppInfo();
  if (result.status !== "available") return result.status;
  if (result.info.bridgeVersion < SAVE_IMAGE_VERSION || !result.info.capabilities.saveImage) {
    return "unavailable";
  }
  if (!activation || activation !== window.__pungdungActivation) return "inactive";
  try {
    const bridge = getPermissionBridge();
    if (!bridge.isNativeMethodAvailable("saveImage")) return "failed";
    const saved = await bridge.saveImage(activation, url);
    return activation === window.__pungdungActivation ? saved : "inactive";
  } catch {
    return "failed";
  }
}

export async function getNativeLocationBridge() {
  const result = await getNativeAppInfo();
  if (result.status !== "available") throw new Error("앱 위치 기능을 확인할 수 없습니다.");
  if (!result.info.capabilities.location) return null;
  const bridge = getPermissionBridge();
  const methods = [
    "getLocationPermission", "requestLocationPermission", "getCurrentLocation",
    "startLocationWatch", "stopLocationWatch",
  ] as const;
  if (!methods.every((method) => bridge.isNativeMethodAvailable(method))) {
    throw new Error("앱 위치 브리지 계약이 일치하지 않습니다.");
  }
  // 프록시를 그대로 반환하면 Promise가 then을 네이티브 메서드로 호출한다.
  return {
    platform: result.info.platform,
    supportsAppSettings: !!result.info.capabilities.appSettings && bridge.isNativeMethodAvailable("openAppSettings"),
    getLocationPermission: bridge.getLocationPermission,
    requestLocationPermission: bridge.requestLocationPermission,
    getCurrentLocation: bridge.getCurrentLocation,
    startLocationWatch: bridge.startLocationWatch,
    stopLocationWatch: bridge.stopLocationWatch,
  };
}

export async function setNativeThemePreference(
  preference: ThemePreference,
  mode: "initialize" | "change",
): Promise<"done" | "unavailable" | "failed"> {
  const result = await getNativeAppInfo();
  if (result.status !== "available") return result.status;
  if (!result.info.capabilities.theme) return "unavailable";
  if (!appBridge?.isNativeMethodAvailable("setThemePreference")) return "failed";
  try {
    return await appBridge.setThemePreference(preference, mode) ? "done" : "failed";
  } catch {
    return "failed";
  }
}

export async function getBoardLayoutSender() {
  const result = await getNativeAppInfo();
  const bridge = appBridge;
  if (result.status !== "available" || result.info.bridgeVersion < BOARD_LAYOUT_VERSION ||
      !result.info.capabilities.boardLayouts || !bridge?.isNativeMethodAvailable("prepareBoardLayouts")) return null;
  return (activation: number, layouts: BoardLayouts) => bridge.prepareBoardLayouts(activation, layouts);
}
