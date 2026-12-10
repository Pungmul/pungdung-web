"use client";

import type { AppBridge, AppInfo } from "@pungdung/bridge-contract";
import { linkBridge } from "@webview-bridge/web";

export type AppInfoResult =
  | { status: "available"; info: AppInfo }
  | { status: "unavailable" }
  | { status: "failed" };

let appBridge: ReturnType<typeof linkBridge<AppBridge>> | undefined;

export async function getNativeAppInfo(): Promise<AppInfoResult> {
  if (typeof window === "undefined" || !("ReactNativeWebView" in window)) {
    return { status: "unavailable" };
  }

  try {
    appBridge ??= linkBridge<AppBridge>({ timeout: 2000, throwOnError: true });
    const deadline = Date.now() + 2000;
    while (!appBridge.isWebViewBridgeAvailable && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!appBridge.isWebViewBridgeAvailable) {
      return { status: "failed" };
    }
    if (!appBridge.isNativeMethodAvailable("getAppInfo")) {
      return { status: "unavailable" };
    }
    return { status: "available", info: await appBridge.getAppInfo() };
  } catch {
    return { status: "failed" };
  }
}
