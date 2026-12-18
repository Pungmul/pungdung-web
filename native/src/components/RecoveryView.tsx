import { requireOptionalNativeModule } from "expo";
import { router, useCanGoBack, useFocusEffect, useTheme } from "expo-router";
import { AppState, Button, Text, View } from "react-native";
import { useCallback, useRef, useState } from "react";

import { observeConnectivity } from "../core/navigation/document-recovery";

export type Failure = "network" | "renderer" | "server";

export function RecoveryView({ failure, retry, recover }: {
  failure: Failure;
  retry: () => void;
  recover: boolean;
}) {
  const { colors } = useTheme();
  const canGoBack = useCanGoBack();
  const [offline, setOffline] = useState(false);
  const disconnected = useRef(false);
  useFocusEffect(useCallback(() => {
    let disposed = false;
    let retried = false;
    let connectedAgain = false;
    let unsubscribe: (() => void) | undefined;
    function resume() {
      if (disposed || retried || AppState.currentState !== "active") return;
      if (!connectedAgain && !(failure === "renderer" && recover)) return;
      retried = true;
      retry();
    }
    resume();
    const listener = AppState.addEventListener("change", resume);
    if (failure === "network" && requireOptionalNativeModule("ExpoNetwork")) {
      void import("expo-network").then(network => {
        if (disposed) return;
        unsubscribe = observeConnectivity(network, online => {
          setOffline(!online);
          if (!online) disconnected.current = true;
          connectedAgain = online && disconnected.current;
          resume();
        });
      }).catch(() => { /* 연결 상태를 읽지 못해도 직접 재시도할 수 있다. */ });
    }
    return () => {
      disposed = true;
      listener.remove();
      unsubscribe?.();
    };
  }, [failure, recover, retry]));

  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 12, backgroundColor: colors.background }}>
      <Text accessibilityRole="alert" style={{ color: colors.text }}>
        {offline ? "인터넷 연결을 확인해 주세요." : "화면을 불러오지 못했어요."}
      </Text>
      <Button title="다시 시도" onPress={retry} />
      {canGoBack && <Button title="뒤로 가기" onPress={() => router.back()} />}
    </View>
  );
}
