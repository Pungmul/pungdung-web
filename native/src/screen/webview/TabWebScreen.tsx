import { memo, useCallback, useContext, useState } from "react";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import { TabBarHeightContext } from "../../core/navigation/tab-bar";
import { TabPreloadContext } from "../../core/navigation/tab-preload";
import { resolveWebTarget, tabRouteForTarget } from "../../core/navigation/web-target";
import { WebScreen } from "./WebScreen";

const TabWebView = memo(WebScreen);

export function TabWebScreen({ defaultTarget }: { defaultTarget: string }) {
  const barHeight = useContext(TabBarHeightContext);
  const { target } = useLocalSearchParams<{ target?: string }>();
  const resolved = typeof target === "string" ? resolveWebTarget(target) : null;
  const initial = defaultTarget === "/home" ? "/login" : defaultTarget;
  const route = tabRouteForTarget(defaultTarget);
  const selected = resolved && tabRouteForTarget(resolved) === route
    ? resolved
    : initial;
  const { generation, next, finish } = useContext(TabPreloadContext);
  const onLoadEnd = useCallback((path: string | null) => {
    if (route) finish(route, path);
  }, [route, finish]);
  const focused = useIsFocused();
  const show = focused || route === next || route === "/";
  const [mountedGeneration, setMountedGeneration] = useState(show ? generation : undefined);
  if (show && mountedGeneration !== generation) setMountedGeneration(generation);
  // 계정이 바뀌면 아직 순서가 오지 않은 이전 탭은 다시 열지 않는다.
  if (!show && mountedGeneration !== generation) return null;
  return (
    <View style={{ flex: 1, paddingBottom: barHeight }}>
      <TabWebView target={selected} onLoadEnd={onLoadEnd} />
    </View>
  );
}
