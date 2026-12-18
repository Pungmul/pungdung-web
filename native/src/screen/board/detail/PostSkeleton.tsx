import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { useTheme } from "expo-router";
import { useEffect } from "react";
import { Animated, Easing, useAnimatedValue, useWindowDimensions, View } from "react-native";

import { BoardSkeletonFrame } from "../BoardSkeletonFrame";

const MAX_WIDTH = 768;
const SIDE_PADDING = 24;
const TOP_GAP = 16;

export function PostSkeleton() {
  return (
    <BoardSkeletonFrame closeLabel="게시글 닫기">
      <PostContentSkeleton />
    </BoardSkeletonFrame>
  );
}

function PostContentSkeleton() {
  const { dark } = useTheme();
  const { background, grey, red } = dark ? darkThemeColors : lightThemeColors;
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, MAX_WIDTH) - SIDE_PADDING * 2;
  const progress = useAnimatedValue(0);

  useEffect(() => {
    const shimmer = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 3000, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    shimmer.start();
    return () => shimmer.stop();
  }, [progress]);

  function bar(width: number, height: number, borderRadius = 4) {
    const translateX = progress.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [-width, width, -width],
    });
    return (
      <View style={{ width, height, borderRadius, overflow: "hidden", backgroundColor: grey[300] }}>
        <Animated.View style={{
          flex: 1, transform: [{ translateX }],
          backgroundImage: `linear-gradient(to right, ${grey[300]}, ${grey[100]}, ${grey[300]})`,
        }} />
      </View>
    );
  }

  return (
    <View accessible accessibilityLabel="게시글 불러오는 중" style={{ flex: 1, backgroundColor: grey[100] }}>
      <View style={{
        alignSelf: "center", width: "100%", maxWidth: MAX_WIDTH, marginTop: TOP_GAP,
        paddingHorizontal: SIDE_PADDING, paddingVertical: 20, gap: 36, backgroundColor: background,
      }}>
        <View style={{ gap: 16 }}>
          {bar(contentWidth * 0.8, 32, 2)}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {bar(48, 24)}
            <View style={{ flexDirection: "row", gap: 4 }}>
              <View style={{ width: 16, height: 16, backgroundColor: grey[300] }} />
              {bar(36, 16)}
            </View>
          </View>
        </View>
        <View style={{ gap: 12 }}>
          {bar(contentWidth, 20)}
          {bar(contentWidth, 20)}
          {bar(contentWidth * 0.4, 20)}
        </View>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {[red[200], grey[200]].map(color => (
            <View key={color} style={{ flexDirection: "row", gap: 4 }}>
              <View style={{ width: 24, height: 24, backgroundColor: color }} />
              {bar(48, 24)}
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
