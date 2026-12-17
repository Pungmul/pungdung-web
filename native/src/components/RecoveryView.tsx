import { requireOptionalNativeModule } from "expo";
import { router, useCanGoBack, useFocusEffect, useTheme } from "expo-router";
import { AppState, Button, Text, View } from "react-native";
import { useCallback, useRef, useState } from "react";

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
    let connectedAgain = false;
    let unsubscribe: (() => void) | undefined;
    function resume() {
      if (AppState.currentState !== "active") return;
      if ((failure === "renderer" && recover) || connectedAgain) retry();
    }
    resume();
    const listener = AppState.addEventListener("change", resume);
    if (failure === "network" && requireOptionalNativeModule("ExpoNetwork")) {
      void import("expo-network").then(async network => {
        if (disposed) return;
        const update = (state: import("expo-network").NetworkState) => {
          if (disposed) return;
          const down = state.isConnected === false || state.isInternetReachable === false;
          setOffline(down);
          if (down) {
            disconnected.current = true;
            connectedAgain = false;
          } else if (disconnected.current && state.isConnected) {
            connectedAgain = true;
            resume();
          }
        };
        const subscription = network.addNetworkStateListener(update);
        unsubscribe = () => subscription.remove();
        update(await network.getNetworkStateAsync());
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
