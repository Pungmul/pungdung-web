import { APP_ACTIVE_EVENT, LOCATION_EVENT } from "@pungdung/bridge-contract";
import type { BridgeWebView as WebViewHandle } from "@webview-bridge/react-native";
import { useFocusEffect } from "expo-router";
import { useRoute } from "expo-router/react-navigation";
import { useCallback, useRef, type RefObject } from "react";
import { AppState } from "react-native";

import { session } from "../../session";
import { locationManager, supportsLocation } from "../../../permission/location/location-module";

export function useWebViewActivation(web: RefObject<WebViewHandle | null>, target: string) {
  const { name } = useRoute();
  const active = useRef<number | null>(null);
  const foreground = useRef(false);
  const initialBoardRevision = useRef(session.boardChanges.getRevision());
  const documentLoading = useRef(true);
  const currentPath = useRef(target.split(/[?#]/)[0]);

  const activate = useCallback((resume: boolean) => {
    if (!foreground.current || documentLoading.current || active.current !== null) return;
    const id = session.activate(name);
    active.current = id;
    locationManager.activate(id, (update) => {
      web.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent("${LOCATION_EVENT}", {detail: ${JSON.stringify(update)}})); true;`
      );
    }, () => currentPath.current);
    session.setPath(id, currentPath.current);
    if (supportsLocation && session.getSnapshot().snapshot.auth.status === "authenticated") {
      locationManager.prepareLightningLocation(id);
    }
    web.current?.injectJavaScript(
      `window.__pungdungActivation = ${id};
       if (window.__pungdungBoardCursor === undefined) window.__pungdungBoardCursor = ${initialBoardRevision.current};
       window.__pungdungBoardRevision = ${session.boardChanges.getRevision()};
       window.dispatchEvent(new CustomEvent("${APP_ACTIVE_EVENT}", {detail: ${resume}})); true;`
    );
  }, [name, web]);

  const deactivate = useCallback((reason?: "blur") => {
    if (active.current === null) return;
    locationManager.deactivate(active.current, reason);
    session.deactivate(active.current);
    active.current = null;
    web.current?.injectJavaScript("window.__pungdungActivation = 0; true;");
  }, [web]);

  useFocusEffect(useCallback(() => {
    foreground.current = AppState.currentState !== "background";
    activate(true);
    const lifecycle = AppState.addEventListener("change", (state) => {
      // iOS 권한 창의 일시적인 inactive 전환은 같은 화면의 요청을 유지한다.
      if (state === "inactive") return;
      foreground.current = state === "active";
      if (foreground.current) activate(true);
      else deactivate();
    });
    return () => {
      foreground.current = false;
      deactivate("blur");
      lifecycle.remove();
    };
  }, [activate, deactivate]));

  return {
    isActive: () => active.current !== null && session.isActive(active.current),
    isForeground: () => foreground.current,
    isLoading: () => documentLoading.current,
    beginLoad() {
      initialBoardRevision.current = session.boardChanges.getRevision();
      documentLoading.current = true;
      deactivate();
    },
    finishLoad() {
      documentLoading.current = false;
      activate(false);
    },
    setPath(path: string) {
      currentPath.current = path.split(/[?#]/)[0];
      if (active.current !== null) session.setPath(active.current, currentPath.current);
    },
  };
}
