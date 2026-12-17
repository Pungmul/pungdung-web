import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRoute } from "expo-router/react-navigation";
import { router, useFocusEffect, useIsFocused, useTheme } from "expo-router";
import type { BridgeWebView as WebViewHandle } from "@webview-bridge/react-native";
import { CLOSE_MODAL_EVENT, MODAL_OPEN, MODAL_CLOSED, APP_ACTIVE_EVENT, APP_USER_AGENT, LEAVE_GUARD_OFF, LEAVE_GUARD_ON, LOCATION_EVENT } from "@pungdung/bridge-contract";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, AppState, BackHandler, Linking, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { WebViewNavigation } from "react-native-webview";

import { createDocumentRecovery } from "../navigation/document-recovery";
import { RecoveryView, type Failure } from "./RecoveryView";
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
  return <RecoverableScreen key={generation + ":" + target} target={target} onLoadEnd={onLoadEnd} />;
}

function RecoverableScreen({ target, onLoadEnd }: WebScreenProps) {
  const [history] = useState(() => createDocumentRecovery(resolveWebTarget(target) ?? "/home"));
  const [error, setError] = useState<{ failure: Failure; recover: boolean } | null>(null);
  const [source, setSource] = useState(history.current);
  const retry = useCallback(() => {
    setSource(history.current());
    setError(null);
  }, [history]);

  if (error) return <RecoveryView {...error} retry={retry} />;
  return (
    <SessionWebView
      target={source}
      onAddress={history.observe}
      onLoadEnd={onLoadEnd}
      fail={failure => {
        setError({ failure, recover: failure === "renderer" && history.canRestore(Date.now()) });
        onLoadEnd?.();
      }}
    />
  );
}

function ViewerStatusBar() {
  const focused = useIsFocused();
  return focused ? <StatusBar style="light" /> : null;
}

function SessionWebView({ target, onLoadEnd, onAddress, fail }: WebScreenProps & {
  onAddress: (url: string) => void;
  fail: (failure: Failure) => void;
}) {
  const { name } = useRoute();
  const web = useRef<WebViewHandle>(null);
  const modalOpen = useRef(false);
  const [modal, setModal] = useState<"image" | "dialog" | null>(null);
  const closeModal = useCallback(() => {
    web.current?.injectJavaScript(`window.dispatchEvent(new Event("${CLOSE_MODAL_EVENT}")); true;`);
  }, []);
  const setGuard = useScreenLeaveGuard(!!modal, closeModal);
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
      if (modalOpen.current) {
        closeModal();
        return true;
      }
      if (router.canGoBack() || !canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => {
      deactivate();
      lifecycle.remove();
      back.remove();
    };
  }, [activate, closeModal]));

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
    <SafeAreaView style={modal === "image" ? { flex: 1, backgroundColor: "black" } : surface} edges={["top"]}>
      {modal === "image" && <ViewerStatusBar />}
      <View style={surface}>
        <BridgeWebView
          ref={web}
          startInLoadingState
          renderLoading={() => (
            <View style={{ position: "absolute", inset: 0, justifyContent: "center", backgroundColor: colors.background }}>
              <ActivityIndicator accessibilityLabel="화면 불러오는 중" color={colors.primary} />
            </View>
          )}
          onError={() => fail("network")}
          onHttpError={({ nativeEvent }) => {
            if (nativeEvent.statusCode >= 500 && resolveWebTarget(nativeEvent.url)) fail("server");
          }}
          onNavigationStateChange={({ url, canGoBack: back }) => {
            const path = resolveWebTarget(url);
            if (!path) return;
            onAddress(url);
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
          injectedJavaScriptBeforeContentLoaded={"window.__pungdungActivation = 0;" + script}
          applicationNameForUserAgent={APP_USER_AGENT}
          onLoadStart={({ nativeEvent }) => {
            onAddress(nativeEvent.url);
            modalOpen.current = false;
            setModal(null);
            documentLoading.current = true;
            locationManager.deactivate(active.current);
            setGuard(false);
          }}
          onContentProcessDidTerminate={() => fail("renderer")}
          onRenderProcessGone={() => fail("renderer")}
          onMessage={({ nativeEvent: { url, data } }) => {
            if (!/^https?:\/\//i.test(url) || !resolveWebTarget(url)) return;
            if (data === BOARD_PAINTED) {
              boardLoading.onPaint();
              return;
            }
            if (data === MODAL_CLOSED || data === MODAL_OPEN(true) || data === MODAL_OPEN(false)) {
              modalOpen.current = data !== MODAL_CLOSED;
              setModal(!modalOpen.current ? null : data === MODAL_OPEN(true) ? "image" : "dialog");
            }
            if (data === LEAVE_GUARD_ON || data === LEAVE_GUARD_OFF) setGuard(data === LEAVE_GUARD_ON);
          }}
          sharedCookiesEnabled
          onShouldStartLoadWithRequest={shouldStart}
        />
        {boardLoading.phase && <BoardLoading target={safeTarget} ready={boardLoading.phase === "fading"} />}
      </View>
    </SafeAreaView>
  );
}
