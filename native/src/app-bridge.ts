import * as Application from "expo-application";
import { Linking, Platform } from "react-native";
import { bridge, createWebView } from "@webview-bridge/react-native";
import { BRIDGE_CONTRACT_VERSION, type AppBridgeState } from "@pungdung/bridge-contract";
import { router } from "expo-router";

import { isChatRoomTarget, resolveWebTarget, tabRouteForTarget } from "./navigation/web-target";

const appBridge = bridge<AppBridgeState>({
  async getAppInfo() {
    return {
      appVersion: Application.nativeApplicationVersion,
      buildNumber: Application.nativeBuildVersion,
      platform: Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "other",
      bridgeVersion: BRIDGE_CONTRACT_VERSION,
      capabilities: { chatStorage: false, location: false, notifications: false },
    };
  },
  async openUrl(href) {
    await navigateToUrl(href, "push");
  },
  async replaceUrl(href) {
    await navigateToUrl(href, "replace");
  },
  async goBack() {
    if (router.canGoBack()) router.back();
  },
});

async function navigateToUrl(href: string, action: "push" | "replace") {
  const target = resolveWebTarget(href);
  if (!target) {
    const url = new URL(href);
    if (!["https:", "http:", "mailto:", "tel:"].includes(url.protocol)) {
      throw new Error("허용되지 않은 URL입니다.");
    }
    await Linking.openURL(url.toString());
    return;
  }
  const tabRoute = tabRouteForTarget(target);
  if (tabRoute) {
    if (router.canDismiss()) router.dismissAll();
    router.navigate({ pathname: tabRoute, params: { target } });
    return;
  }
  if (isChatRoomTarget(target)) {
    const route = { pathname: "/chat/room" as const, params: { target } };
    if (action === "replace") router.replace(route);
    else router.push(route, { withAnchor: true });
    return;
  }
  const route = { pathname: "/screen" as const, params: { target } };
  if (action === "replace") router.replace(route);
  else router.push(route);
}

export const { WebView: BridgeWebView } = createWebView({ bridge: appBridge });
