"use client";

import { type AppBridge, type AppInfo, type AuthSnapshot, BRIDGE_CONTRACT_VERSION } from "@pungdung/bridge-contract";
import { linkBridge } from "@webview-bridge/web";

export type AppInfoResult =
  | { status: "available"; info: AppInfo }
  | { status: "unavailable" }
  | { status: "failed" };

let appBridge: ReturnType<typeof linkBridge<AppBridge>> | undefined;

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
    return { status: "available", info: await bridge.getAppInfo() };
  } catch {
    return { status: "failed" };
  }
}

export async function openNativeUrl(href: string): Promise<"done" | "unavailable" | "failed"> {
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("openUrl")) return "unavailable";
    await bridge.openUrl(href);
    return "done";
  } catch {
    return "failed";
  }
}

export async function goBackInNative(): Promise<"done" | "unavailable" | "failed"> {
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("goBack")) return "unavailable";
    if (await bridge.goBack() === false) return "unavailable";
    return "done";
  } catch {
    return "failed";
  }
}

export async function replaceNativeUrl(href: string): Promise<"done" | "unavailable" | "failed"> {
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) return "unavailable";
  try {
    const ready = await getReadyBridge();
    if (!ready) return "unavailable";
    const { bridge } = ready;
    if (!bridge.isNativeMethodAvailable("replaceUrl")) return "unavailable";
    await bridge.replaceUrl(href);
    return "done";
  } catch {
    return "failed";
  }
}

export async function syncNativeSession(activation: number, snapshot: AuthSnapshot) {
  const result = await getNativeAppInfo();
  if (result.status !== "available" || result.info.bridgeVersion < BRIDGE_CONTRACT_VERSION) return;
  if (!appBridge?.isNativeMethodAvailable("syncAuthSnapshot")) return;
  await appBridge.syncAuthSnapshot(activation, snapshot);
}
