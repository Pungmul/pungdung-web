import * as Application from "expo-application";
import { Linking, Platform } from "react-native";
import { bridge, createWebView } from "@webview-bridge/react-native";
import { BRIDGE_CONTRACT_VERSION, type AppBridgeState, type AppSnapshot } from "@pungdung/bridge-contract";
import { router } from "expo-router";

import { share, supportsFileShare } from "../media/share";
import { openMap } from "../navigation/map";
import { saveImage, supportsImageSave } from "../media/image-library";
import { locationManager, supportsLocation } from "../../permission/location/location-module";
import { themeStore } from "../../shared/theme";
import { nativeToasts } from "../../shared/toast/toast-store";
import { requestStackBack } from "../navigation/useStackBack";
import { navigateToUrl } from "../navigation/navigate";
import { boardLayouts } from "./board-layouts";
import { session } from "../session";
import { resolveWebTarget } from "../navigation/web-target";

function checkScreen(activation?: number) {
  // 구버전 웹은 활성 화면 번호를 전달하지 않는다.
  if (activation !== undefined && !session.isActive(activation)) throw new Error("이전 화면의 요청입니다.");
}

const appBridge = bridge<AppBridgeState>({
  ...locationManager.methods,
  recordBoardChange: session.boardChanges.recordBoardChange,
  readBoardChanges: session.boardChanges.readBoardChanges,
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
        boardLayouts: true, boardChanges: true, toast: true, theme: true,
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
    return requestStackBack(activation);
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

export const { WebView: BridgeWebView } = createWebView({ bridge: appBridge });
