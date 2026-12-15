import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { router, useTheme } from "expo-router";
import { useEffect } from "react";
import { Animated, Easing, Pressable, useAnimatedValue, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

function HotPostBannerSkeleton() {
  const { grey } = useTheme().dark ? darkThemeColors : lightThemeColors;
  const opacity = useAnimatedValue(1);

  useEffect(() => {
    const timing = (toValue: number) => Animated.timing(opacity, {
      toValue, duration: 1000, easing: Easing.bezier(0.4, 0, 0.6, 1), useNativeDriver: true,
    });
    const pulse = Animated.loop(Animated.sequence([timing(0.5), timing(1)]));
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  return (
    <View style={{ height: 64, paddingHorizontal: 16, justifyContent: "center", backgroundColor: grey[100] }}>
      <View style={{ backgroundColor: "#fef2f2", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 }}>
        <Animated.View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: grey[200], opacity }} />
      </View>
    </View>
  );
}

export function BoardLoading() {
  const { colors, dark } = useTheme();
  const { grey } = dark ? darkThemeColors : lightThemeColors;
  const placeholder = { backgroundColor: grey[300], borderRadius: 4 };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <View style={{ height: 50, justifyContent: "center" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="게시판 닫기"
          onPress={() => router.back()}
          style={{ position: "absolute", left: 12, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
        >
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d="M5 5l14 14M5 19L19 5" fill="none" stroke={colors.text} strokeWidth={2} />
          </Svg>
        </Pressable>
      </View>
      <View accessible accessibilityLabel="게시판 불러오는 중">
        <HotPostBannerSkeleton />
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={{ gap: 8, paddingVertical: 24, paddingHorizontal: 32 }}>
            <View style={[placeholder, { height: 20 }]} />
            <View style={[placeholder, { width: 48, height: 12 }]} />
            <View style={[placeholder, { height: 8 }]} />
            <View style={[placeholder, { height: 8 }]} />
            <View style={[placeholder, { width: 128, height: 8 }]} />
          </View>
        ))}
      </View>
    </View>
  );
}
