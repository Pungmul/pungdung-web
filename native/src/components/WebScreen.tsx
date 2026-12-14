import { useCallback, useRef, useSyncExternalStore } from "react";
import { router, useFocusEffect } from "expo-router";
import type { BridgeWebView as WebViewHandle } from "@webview-bridge/react-native";
import { APP_ACTIVE_EVENT, APP_USER_AGENT, LEAVE_GUARD_OFF, LEAVE_GUARD_ON } from "@pungdung/bridge-contract";
import { AppState, BackHandler, Linking, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { WebViewNavigation } from "react-native-webview";

import { useScreenLeaveGuard } from "../navigation/useScreenLeaveGuard";
import { session } from "../session";
import { BridgeWebView } from "../app-bridge";
import { resolveWebTarget, WEB_BASE_URL } from "../navigation/web-target";

export function WebScreen({ target }: { target: string }) {
  const { generation } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return <SessionWebView key={generation} target={target} />;
}

function SessionWebView({ target }: { target: string }) {
  const setGuard = useScreenLeaveGuard();
  const web = useRef<WebViewHandle>(null);
  const active = useRef<number | null>(null);
  const canGoBack = useRef(false);
  const safeTarget = resolveWebTarget(target) ?? "/home";

  const currentPath = useRef(safeTarget);

  const activate = useCallback((resume: boolean) => {
    const id = session.activate();
    active.current = id;
    session.setPath(id, currentPath.current);
    web.current?.injectJavaScript(
      `window.__pungdungActivation = ${id};
       window.dispatchEvent(new CustomEvent("${APP_ACTIVE_EVENT}", {detail: ${resume}})); true;`
    );
  }, []);

  useFocusEffect(useCallback(() => {
    const deactivate = () => {
      if (active.current !== null) session.deactivate(active.current);
      active.current = null;
    };
    activate(true);
    const lifecycle = AppState.addEventListener("change", (state) => {
      if (state === "active") activate(true);
      else deactivate();
    });
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (router.canGoBack() || !canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => {
      deactivate();
      lifecycle.remove();
      back.remove();
    };
  }, [activate]));

  function shouldStart(request: WebViewNavigation) {
    if (request.url === "about:blank") return true;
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
        ref={web}
        onNavigationStateChange={({ url, canGoBack: back }) => {
          const path = resolveWebTarget(url);
          if (!path) return;
          currentPath.current = path.split(/[?#]/)[0];
          canGoBack.current = back;
          if (active.current !== null) session.setPath(active.current, currentPath.current);
        }}
        onLoadEnd={() => {
          if (active.current !== null) activate(false);
        }}
        source={{ uri: new URL(safeTarget, WEB_BASE_URL).toString() }}
        style={styles.webview}
        applicationNameForUserAgent={APP_USER_AGENT}
        onLoadStart={() => setGuard(false)}
        onMessage={({ nativeEvent: { url, data } }) => {
          if (data !== LEAVE_GUARD_ON && data !== LEAVE_GUARD_OFF) return;
          if (/^https?:\/\//i.test(url) && resolveWebTarget(url)) setGuard(data === LEAVE_GUARD_ON);
        }}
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
