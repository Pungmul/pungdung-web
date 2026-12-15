import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useRoute } from "expo-router/react-navigation";
import { router, useFocusEffect, useTheme } from "expo-router";
import type { BridgeWebView as WebViewHandle } from "@webview-bridge/react-native";
import { APP_ACTIVE_EVENT, APP_USER_AGENT, LEAVE_GUARD_OFF, LEAVE_GUARD_ON, LOCATION_EVENT } from "@pungdung/bridge-contract";
import { AppState, BackHandler, Linking, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { WebViewNavigation } from "react-native-webview";

import { useScreenLeaveGuard } from "../navigation/useScreenLeaveGuard";
import { locationManager } from "../location-module";
import { themeScript, themeStore } from "../theme";
import { session } from "../session";
import { BridgeWebView } from "../app-bridge";
import { BoardLoading } from "./BoardLoading";
import { BOARD_PAINTED, useBoardLoading } from "./useBoardLoading";
import { resolveWebTarget, WEB_BASE_URL } from "../navigation/web-target";

type WebScreenProps = { target: string; onLoadEnd?: () => void };

export function WebScreen({ target, onLoadEnd }: WebScreenProps) {
  const generation = useSyncExternalStore(session.subscribe, () => session.getSnapshot().generation);
  return <SessionWebView key={generation} target={target} onLoadEnd={onLoadEnd} />;
}

function SessionWebView({ target, onLoadEnd }: WebScreenProps) {
  const { name } = useRoute();
  const setGuard = useScreenLeaveGuard();
  const web = useRef<WebViewHandle>(null);
  const { dark, colors } = useTheme();
  const preference = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot);
  const script = themeScript({ preference: preference ?? null, effectiveTheme: dark ? "dark" : "light" });
  const surface = { flex: 1, backgroundColor: colors.background };

  useEffect(() => {
    web.current?.injectJavaScript(script);
  }, [script]);

  const active = useRef<number | null>(null);
  const canGoBack = useRef(false);
  const documentLoading = useRef(true);
  const safeTarget = resolveWebTarget(target) ?? "/home";

  const currentPath = useRef(safeTarget);
  const boardLoading = useBoardLoading(safeTarget);

  const activate = useCallback((resume: boolean) => {
    const id = session.activate(name);
    active.current = id;
    locationManager.activate(id, (update) => {
      web.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent("${LOCATION_EVENT}", {detail: ${JSON.stringify(update)}})); true;`
      );
    });
    session.setPath(id, currentPath.current);
    web.current?.injectJavaScript(
      `window.__pungdungActivation = ${id};
       window.dispatchEvent(new CustomEvent("${APP_ACTIVE_EVENT}", {detail: ${resume}})); true;`
    );
  }, [name]);

  useFocusEffect(useCallback(() => {
    const deactivate = () => {
      locationManager.deactivate(active.current);
      if (active.current !== null) session.deactivate(active.current);
      active.current = null;
    };
    activate(true);
    const lifecycle = AppState.addEventListener("change", (state) => {
      // iOS 권한 창의 일시적인 inactive 전환은 같은 화면의 요청을 유지한다.
      if (state === "background") deactivate();
      if (state === "active" && active.current === null) activate(true);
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
    <SafeAreaView style={surface} edges={["top"]}>
      <View style={surface}>
        <BridgeWebView
          ref={web}
          onError={boardLoading.onError}
          onNavigationStateChange={({ url, canGoBack: back }) => {
            const path = resolveWebTarget(url);
            if (!path) return;
            currentPath.current = path.split(/[?#]/)[0];
            canGoBack.current = back;
            if (active.current !== null) session.setPath(active.current, currentPath.current);
          }}
          onLoadEnd={onLoadEnd}
          onLoad={() => {
            // iOS는 같은 문서의 pushState, replaceState에도 로드 완료를 알린다.
            if (!documentLoading.current) return;
            documentLoading.current = false;
            boardLoading.onLoad(code => web.current?.injectJavaScript(code));
            web.current?.injectJavaScript(script);
            if (active.current !== null) activate(false);
          }}
          source={{ uri: new URL(safeTarget, WEB_BASE_URL).toString() }}
          style={surface}
          injectedJavaScriptBeforeContentLoaded={script}
          applicationNameForUserAgent={APP_USER_AGENT}
          onLoadStart={() => {
            documentLoading.current = true;
            locationManager.deactivate(active.current);
            setGuard(false);
          }}
          onContentProcessDidTerminate={() => locationManager.deactivate(active.current)}
          onRenderProcessGone={() => locationManager.deactivate(active.current)}
          onMessage={({ nativeEvent: { url, data } }) => {
            if (data !== BOARD_PAINTED && data !== LEAVE_GUARD_ON && data !== LEAVE_GUARD_OFF) return;
            if (!/^https?:\/\//i.test(url) || !resolveWebTarget(url)) return;
            if (data === BOARD_PAINTED) {
              boardLoading.onPaint();
              return;
            }
            setGuard(data === LEAVE_GUARD_ON);
          }}
          sharedCookiesEnabled
          onShouldStartLoadWithRequest={shouldStart}
        />
        {boardLoading.phase && <BoardLoading target={safeTarget} ready={boardLoading.phase === "fading"} />}
      </View>
    </SafeAreaView>
  );
}
