import * as Application from "expo-application";
import { Linking, Platform } from "react-native";
import { bridge, createWebView } from "@webview-bridge/react-native";
import { BRIDGE_CONTRACT_VERSION, type AppBridgeState, type AppSnapshot } from "@pungdung/bridge-contract";
import { router } from "expo-router";

import { share, supportsFileShare } from "./media/share";
import { openMap } from "./navigation/map";
import { saveImage, supportsImageSave } from "./media/image-library";
import { locationManager, supportsLocation } from "./location-module";
import { themeStore } from "./theme";
import { nativeToasts } from "./toast";
import { detailPath } from "./navigation/stack-window";
import { boardLayouts } from "./navigation/board-layouts";
import { session } from "./session";
import { isChatRoomTarget, resolveExternalUrl, resolveWebTarget, shouldPushBoardList, tabRouteForTarget } from "./navigation/web-target";

function checkScreen(activation?: number) {
  // 구버전 웹은 활성 화면 번호를 전달하지 않는다.
  if (activation !== undefined && !session.isActive(activation)) throw new Error("이전 화면의 요청입니다.");
}

const appBridge = bridge<AppBridgeState>({
  ...locationManager.methods,
  saveImage,
  share,
  openMap,
  setThemePreference: themeStore.setPreference,
  async getAppInfo() {
    return {
      appVersion: Application.nativeApplicationVersion,
      buildNumber: Application.nativeBuildVersion,
      platform: Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "other",
      bridgeVersion: BRIDGE_CONTRACT_VERSION,
      capabilities: {
        boardLayouts: true, toast: true, theme: true,
        appSettings: Platform.OS === "ios" || Platform.OS === "android",
        saveImage: supportsImageSave,
        shareLink: true, shareFile: supportsFileShare, openMap: true,
        location: supportsLocation,
        chatStorage: false, notifications: false,
      },
    };
  },
  async prepareBoardLayouts(activation, layouts) {
    if (session.isActive(activation)) boardLayouts.prepare(layouts);
  },
  async updateToast(activation, command) {
    if (session.isActive(activation)) nativeToasts.update(command);
  },
  async openAppSettings(activation) {
    checkScreen(activation);
    await Linking.openSettings();
  },
  async openUrl(href, activation) {
    checkScreen(activation);
    await navigateToUrl(href, "push");
  },
  async replaceUrl(href, activation) {
    checkScreen(activation);
    await navigateToUrl(href, "replace");
  },
  async goBack(activation) {
    checkScreen(activation);
    if (!router.canGoBack()) return false;
    router.back();
    return true;
  },
  syncAppSnapshot,
  async syncAuthSnapshot(activation, auth) {
    await syncAppSnapshot(activation, { auth, profile: auth.status === "authenticated" ? { profileImageUrl: null } : null });
  },
}).use(({ url }, next) => {
  if (!url || !resolveWebTarget(url) || !/^https?:\/\//i.test(url)) {
    throw new Error("앱 웹 주소에서만 브리지를 사용할 수 있습니다.");
  }
  return next();
});

async function syncAppSnapshot(activation: number, snapshot: AppSnapshot) {
  if (!session.sync(activation, snapshot)) return;
  locationManager.deactivate(activation);
  boardLayouts.clear();
  nativeToasts.hide();
  if (router.canDismiss()) router.dismissAll();
  router.replace({ pathname: "/", params: { target: snapshot.auth.status === "authenticated" ? "/home" : "/login" } });
}

export async function navigateToUrl(href: string, action: "push" | "replace") {
  const target = resolveWebTarget(href);
  if (!target) {
    const external = resolveExternalUrl(href);
    if (!external) throw new Error("허용되지 않은 URL입니다.");
    await Linking.openURL(external);
    return;
  }
  const tabRoute = tabRouteForTarget(target);
  if (tabRoute) {
    if (router.canDismiss()) router.dismissAll();
    router.navigate({ pathname: tabRoute, params: { target } });
    return;
  }
  if (action === "push" && shouldPushBoardList(session.getActivePath(), target)) {
    router.push({ pathname: "/board/list", params: { target } });
    return;
  }
  if (isChatRoomTarget(target)) {
    const route = { pathname: "/chat/room" as const, params: { target } };
    if (action === "replace") router.replace(route);
    else router.push(route, { withAnchor: true });
    return;
  }
  const route = { pathname: detailPath(session.getActiveRoute()), params: { target } };
  if (action === "replace") router.replace(route);
  else router.push(route);
}

export const { WebView: BridgeWebView } = createWebView({ bridge: appBridge });
