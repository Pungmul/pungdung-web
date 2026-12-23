"use client";

import {
  APP_SNAPSHOT_VERSION,
  type AppBridge,
  type AppInfo,
  type AppSnapshot,
  AUTH_SNAPSHOT_VERSION,
  BOARD_CHANGES_VERSION,
  BOARD_LAYOUT_VERSION,
  type BoardChange,
  type BoardLayouts,
  DEVICE_ACTION_VERSION,
  isBoardChange,
  type MapDestination,
  SAVE_IMAGE_VERSION,
  type SaveImageResult,
  type ShareContent,
  type ThemePreference,
  TOAST_VERSION,
  type ToastCommand,
} from "@pungdung/bridge-contract";
import { linkBridge } from "@webview-bridge/web";

import { requestBoardRecheck } from "./boardSyncFallback";
import { getNativePort } from "./native-port";
import { getRuntimeEnvironment } from "./view/isWebViewUserAgent";

export type AppInfoResult =
  | { status: "available"; info: AppInfo }
  | { status: "unavailable" }
  | { status: "failed" };

let appBridge: ReturnType<typeof linkBridge<AppBridge>> | undefined;
let toastSupported: boolean | undefined;
let boardChangesSupported: boolean | undefined;

async function getReadyBridge() {
  appBridge ??= linkBridge<AppBridge>({ timeout: 2000, throwOnError: true });
  const deadline = Date.now() + 2000;
  while (!appBridge.isWebViewBridgeAvailable && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return appBridge.isWebViewBridgeAvailable ? { bridge: appBridge } : null;
}

export async function getNativeAppInfo(): Promise<AppInfoResult> {
  if (!getNativePort()) {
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
    boardChangesSupported = info.bridgeVersion >= BOARD_CHANGES_VERSION &&
      info.capabilities?.boardChanges === true;
    toastSupported = info.bridgeVersion >= TOAST_VERSION && info.capabilities?.toast === true;
    return { status: "available", info };
  } catch {
    return { status: "failed" };
  }
}

async function getBoardBridge(activation: number) {
  if (!getNativePort() || !activation) return;
  if (boardChangesSupported === undefined) await getNativeAppInfo();
  if (activation !== window.__pungdungActivation || !boardChangesSupported ||
      !appBridge?.isNativeMethodAvailable("recordBoardChange") ||
      !appBridge.isNativeMethodAvailable("readBoardChanges")) return;
  // 브리지 Proxy를 직접 반환하면 Promise가 then을 네이티브 메서드로 호출한다.
  return { bridge: appBridge };
}

export async function recordNativeBoardChange(change: BoardChange, reflected?: Promise<boolean>) {
  if (getRuntimeEnvironment() !== "webview") return false;
  const activation = window.__pungdungActivation;
  let recorded = false;
  try {
    if (!activation) return false;
    const ready = await getBoardBridge(activation);
    if (!ready) return false;
    const revision = await ready.bridge.recordBoardChange(activation, change);
    recorded = Number.isSafeInteger(revision) && revision > 0;
    if (!recorded || activation !== window.__pungdungActivation) return false;
    // RN 기록과 현재 문서의 조회 성공은 별개다. 실패한 번호는 복귀 시 다시 읽는다.
    window.__pungdungBoardRevision = Math.max(window.__pungdungBoardRevision ?? 0, revision);
    if (reflected && !await reflected) return true;
    if (activation === window.__pungdungActivation && window.__pungdungBoardCursor === revision - 1) {
      window.__pungdungBoardCursor = revision;
    }
    return true;
  } catch {
    return false;
  } finally {
    // 서버 쓰기를 반복하지 않고, 복귀한 문서에서만 재조회한다.
    if (!recorded) requestBoardRecheck();
  }
}

export async function readNativeBoardChanges(activation: number, after: number) {
  try {
    const ready = await getBoardBridge(activation);
    const changes = await ready?.bridge.readBoardChanges(activation, after);
    return Array.isArray(changes) && changes.every(isBoardChange) ? changes : null;
  } catch {
    return null;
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

export type NativeNavigationResult = "done" | "unavailable" | "inactive" | "failed";

type NavigationRequest =
  | { method: "openUrl" | "replaceUrl"; href: string }
  | { method: "goBack" };

async function navigateInNative(request: NavigationRequest): Promise<NativeNavigationResult> {
  if (!getNativePort()) return "unavailable";
  const activation = window.__pungdungActivation;
  const isInactive = () => activation === 0 || activation !== window.__pungdungActivation;
  if (isInactive()) return "inactive";

  try {
    const ready = await getReadyBridge();
    if (isInactive()) return "inactive";
    if (!ready) return "failed";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable(request.method)) return "unavailable";

    const args = screenArgs(activation);
    if (request.method === "goBack") {
      const handled = await bridge.goBack(...args);
      if (handled === false) return isInactive() ? "inactive" : "unavailable";
    } else {
      await bridge[request.method](request.href, ...args);
    }
    return "done";
  } catch {
    return isInactive() ? "inactive" : "failed";
  }
}

export function openNativeUrl(href: string) {
  return navigateInNative({ method: "openUrl", href });
}

export function replaceNativeUrl(href: string) {
  return navigateInNative({ method: "replaceUrl", href });
}

export function goBackInNative() {
  return navigateInNative({ method: "goBack" });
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
  const activation = typeof window !== "undefined" ? window.__pungdungActivation : undefined;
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
