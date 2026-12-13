import { Linking, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { WebViewNavigation } from "react-native-webview";

import { BridgeWebView } from "../app-bridge";
import { resolveWebTarget, WEB_BASE_URL } from "../navigation/web-target";

export function WebScreen({ target }: { target: string }) {
  const safeTarget = resolveWebTarget(target) ?? "/home";

  function shouldStart(request: WebViewNavigation) {
    if (request.url.startsWith("about:") || request.url.startsWith("blob:") || request.url.startsWith("data:")) return true;
    if (resolveWebTarget(request.url)) return true;
    try {
      const url = new URL(request.url);
      if (["https:", "http:", "mailto:", "tel:"].includes(url.protocol)) {
        void Linking.openURL(url.toString()).catch(() => {});
      }
    } catch {
      return false;
    }
    return false;
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <BridgeWebView
        source={{ uri: new URL(safeTarget, WEB_BASE_URL).toString() }}
        style={styles.webview}
        applicationNameForUserAgent="React-Native WebView"
        sharedCookiesEnabled
        onShouldStartLoadWithRequest={shouldStart}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#ffffff" },
  webview: { flex: 1 },
});
