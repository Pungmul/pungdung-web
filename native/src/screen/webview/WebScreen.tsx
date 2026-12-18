import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { router, useFocusEffect, useIsFocused, useTheme } from "expo-router";
import type { BridgeWebView as WebViewHandle } from "@webview-bridge/react-native";
import { CLOSE_MODAL_EVENT, MODAL_OPEN, MODAL_CLOSED, APP_USER_AGENT, LEAVE_GUARD_OFF, LEAVE_GUARD_ON } from "@pungdung/bridge-contract";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, BackHandler, Linking, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { WebViewProps } from "react-native-webview";

import { createDocumentRecovery } from "../../core/navigation/document-recovery";
import { RecoveryView, type Failure } from "../../components/RecoveryView";
import { useScreenLeaveGuard } from "./useScreenLeaveGuard";
import { useWebViewActivation } from "./useWebViewActivation";
import { themeScript, themeStore } from "../../shared/theme";
import { session } from "../../core/session";
import { BridgeWebView } from "../../core/bridge/app-bridge";
import { navigateToUrl } from "../../core/navigation/navigate";
import { ScreenSkeleton } from "../ScreenSkeleton";
import { SCREEN_PAINTED, useScreenLoading } from "../useScreenLoading";
import { resolveExternalUrl, resolveWebTarget, WEB_BASE_URL } from "../../core/navigation/web-target";

type WebScreenProps = { target: string; onLoadEnd?: (path: string | null) => void };

export function WebScreen({ target, onLoadEnd }: WebScreenProps) {
  const generation = useSyncExternalStore(session.subscribe, () => session.getSnapshot().generation);
  return <RecoverableScreen key={generation + ":" + target} target={target} onLoadEnd={onLoadEnd} />;
}

function RecoverableScreen({ target, onLoadEnd }: WebScreenProps) {
  const [history] = useState(() => createDocumentRecovery(resolveWebTarget(target) ?? "/home"));
  const [error, setError] = useState<{ failure: Failure; recover: boolean } | null>(null);
  const [source, setSource] = useState(target);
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
        onLoadEnd?.(null);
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

  const canGoBack = useRef(false);
  const safeTarget = resolveWebTarget(target) ?? "/home";
  const activation = useWebViewActivation(web, safeTarget);
  const loading = useScreenLoading(safeTarget);

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (modalOpen.current) {
        closeModal();
        return true;
      }
      if (router.canGoBack() || !canGoBack.current) return false;
      web.current?.goBack();
      return true;
    });
    return () => back.remove();
  }, [closeModal]));

  const shouldStart: NonNullable<WebViewProps["onShouldStartLoadWithRequest"]> = request => {
    if (request.url === "about:blank") return true;
    if (resolveWebTarget(request.url)) return true;
    const external = resolveExternalUrl(request.url);
    if (external && request.isTopFrame && activation.isForeground()) void Linking.openURL(external).catch(() => {});
    return false;
  };

  return (
    <SafeAreaView style={modal === "image" ? { flex: 1, backgroundColor: "black" } : surface} edges={["top"]}>
      {modal === "image" && <ViewerStatusBar />}
      <View style={surface}>
        <BridgeWebView
          ref={web}
          startInLoadingState={loading.kind === null}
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
            activation.setPath(path);
            canGoBack.current = back;
          }}
          onLoad={({ nativeEvent }) => {
            // iOS는 같은 문서의 pushState, replaceState에도 로드 완료를 알린다.
            if (!activation.isLoading()) return;
            loading.onLoad(code => web.current?.injectJavaScript(code));
            web.current?.injectJavaScript(script);
            activation.finishLoad();
            onLoadEnd?.(resolveWebTarget(nativeEvent.url));
          }}
          source={{ uri: new URL(safeTarget, WEB_BASE_URL).toString() }}
          style={surface}
          injectedJavaScriptBeforeContentLoaded={"window.__pungdungActivation = 0;" + script}
          applicationNameForUserAgent={APP_USER_AGENT}
          onLoadStart={({ nativeEvent }) => {
            // Android는 같은 문서의 replaceState에도 완료 이벤트 없이 로드 시작을 보낸다.
            if (Platform.OS === "android" && !nativeEvent.loading) return;
            onAddress(nativeEvent.url);
            modalOpen.current = false;
            setModal(null);
            activation.beginLoad();
            setGuard(false);
          }}
          onContentProcessDidTerminate={() => fail("renderer")}
          onRenderProcessGone={() => fail("renderer")}
          onMessage={({ nativeEvent: { url, data } }) => {
            if (!/^https?:\/\//i.test(url) || !resolveWebTarget(url)) return;
            if (data === SCREEN_PAINTED) {
              loading.onPaint();
              return;
            }
            if (data === MODAL_CLOSED || data === MODAL_OPEN(true) || data === MODAL_OPEN(false)) {
              modalOpen.current = data !== MODAL_CLOSED;
              setModal(!modalOpen.current ? null : data === MODAL_OPEN(true) ? "image" : "dialog");
            }
            if (data === LEAVE_GUARD_ON || data === LEAVE_GUARD_OFF) setGuard(data === LEAVE_GUARD_ON);
          }}
          sharedCookiesEnabled
          // WebView 기본 목록 밖의 스킴도 OS로 자동 전달되기 전에 직접 검사한다.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={shouldStart}
          onOpenWindow={({ nativeEvent }) => {
            if (activation.isActive()) {
              void navigateToUrl(nativeEvent.targetUrl, "push").catch(() => {});
            }
          }}
        />
        {loading.kind && loading.phase && (
          <ScreenSkeleton target={safeTarget} kind={loading.kind} ready={loading.phase === "fading"} />
        )}
      </View>
    </SafeAreaView>
  );
}
