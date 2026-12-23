import { useEffect, useState, type ReactElement } from "react";
import { Animated, Easing, StyleSheet, useAnimatedValue } from "react-native";

const FADE_DURATION_MS = 150;

type Props = { children: ReactElement; ready: boolean };

export function SkeletonOverlay({ children, ready }: Props) {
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
      {children}
    </Animated.View>
  );
}
