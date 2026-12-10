import * as Application from "expo-application";
import { Platform } from "react-native";
import { bridge, createWebView } from "@webview-bridge/react-native";
import { BRIDGE_CONTRACT_VERSION, type AppBridgeState } from "@pungdung/bridge-contract";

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
});

export const { WebView: BridgeWebView } = createWebView({ bridge: appBridge });
