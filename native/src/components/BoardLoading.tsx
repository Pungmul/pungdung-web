import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { isLoaded } from "expo-font";
import { router, useTheme } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Text, useWindowDimensions, Animated, Easing, Pressable, useAnimatedValue, StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { boardLayouts } from "../navigation/board-layouts";
import { PostSkeleton } from "./PostSkeleton";

const FADE_DURATION_MS = 150;

type SkeletonProps = { target: string; post: boolean };

export function BoardLoading({ ready, ...props }: SkeletonProps & { ready: boolean }) {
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
      <BoardSkeleton {...props} />
    </Animated.View>
  );
}

function BoardSkeleton({ target, post }: SkeletonProps) {
  const { colors, dark } = useTheme();
  const { grey } = dark ? darkThemeColors : lightThemeColors;
  const { width } = useWindowDimensions();
  const fontsReady = isLoaded("BoardNeo400") && isLoaded("BoardNeo600");
  const layout = !post && fontsReady ? boardLayouts.get(target, width, dark) : undefined;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <View style={{ height: 50, justifyContent: "center" }}>
        {layout && (
          <Text numberOfLines={1} style={[styles.title, { color: grey[800] }]}>
            {layout.title}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={post ? "게시글 닫기" : "게시판 닫기"}
          onPress={() => router.back()}
          style={{ position: "absolute", left: 12, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
        >
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d="M5 5l14 14M5 19L19 5" fill="none" stroke={grey[800]} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </Pressable>
      </View>
      {layout && layout.tabs.length > 0 && (
        <View style={{ flexDirection: "row", height: 48, paddingHorizontal: width >= 768 ? 20 : 12, overflow: "hidden", borderBottomWidth: 1, borderBottomColor: grey[200] }}>
          {layout.tabs.map(tab => {
            const active = layout.selected === tab;
            return (
              <View key={tab.id} style={{ minWidth: width >= 768 ? 96 : 72, justifyContent: "center" }}>
                <Text style={[styles.tab, width >= 768 && styles.wideTab, { color: active ? grey[800] : grey[500] }]}>
                  {tab.label}
                </Text>
                {active && <View style={[styles.underline, { backgroundColor: grey[800] }]} />}
              </View>
            );
          })}
        </View>
      )}
      {post ? <PostSkeleton /> : (
        <View accessible accessibilityLabel="게시판 불러오는 중" style={{ flex: 1, justifyContent: "center", overflow: "hidden" }}>
          {layout?.rects.length ? (
            <Svg width="100%" height="100%">
              {layout.rects.map(({ x, y, width, height, radius, color }, index) => (
                <Rect key={index} x={x} y={y} width={width} height={height} rx={radius} fill={color} />
              ))}
            </Svg>
          ) : <ActivityIndicator />}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    paddingHorizontal: 60,
    textAlign: "center",
    fontFamily: "BoardNeo400",
    fontSize: 20,
    lineHeight: 30,
    includeFontPadding: false,
    // iOS Text와 WebKit의 한글 기준선 차이를 맞춘다.
    top: Platform.OS === "ios" ? -0.5 : 0,
  },
  tab: {
    fontFamily: "BoardNeo600",
    textAlign: "center",
    fontSize: 15,
    lineHeight: 23,
    includeFontPadding: false,
  },
  wideTab: { fontSize: 18, lineHeight: 27 },
  underline: { position: "absolute", bottom: 0, left: 0, right: 0, height: 2 },
});
