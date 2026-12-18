import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, useAnimatedValue } from "react-native";

import { PostSkeleton } from "./board/detail/PostSkeleton";
import { BoardListSkeleton } from "./board/list/BoardListSkeleton";
import type { SkeletonKind } from "./useScreenLoading";

const FADE_DURATION_MS = 150;

type Props = { kind: SkeletonKind; target: string; ready: boolean };

export function ScreenSkeleton({ kind, target, ready }: Props) {
  const [hidden, setHidden] = useState(false);
  const opacity = useAnimatedValue(1);
  useEffect(() => {
    if (!ready) return;
    const fade = Animated.timing(opacity, {
      toValue: 0, duration: FADE_DURATION_MS, easing: Easing.out(Easing.quad), useNativeDriver: true,
    });
    fade.start(({ finished }) => {
      if (finished) setHidden(true);
    });
    return () => fade.stop();
  }, [opacity, ready]);

  if (hidden) return null;
  return (
    <Animated.View pointerEvents={ready ? "none" : "auto"} style={[StyleSheet.absoluteFill, { opacity }]}>
      {kind === "post" ? <PostSkeleton /> : <BoardListSkeleton target={target} />}
    </Animated.View>
  );
}
