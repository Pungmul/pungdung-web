import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { router, useTheme } from "expo-router";
import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

type Props = { title?: string; closeLabel: string; children: ReactNode };

export function BoardSkeletonFrame({ title, closeLabel, children }: Props) {
  const { colors, dark } = useTheme();
  const { grey } = dark ? darkThemeColors : lightThemeColors;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <View style={{ height: 50, justifyContent: "center" }}>
        {title !== undefined && (
          <Text numberOfLines={1} style={[styles.title, { color: grey[800] }]}>
            {title}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={() => router.back()}
          style={{ position: "absolute", left: 12, width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
        >
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d="M5 5l14 14M5 19L19 5" fill="none" stroke={grey[800]} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </Pressable>
      </View>
      {children}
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
});
