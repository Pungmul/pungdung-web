import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { isLoaded } from "expo-font";
import { useTheme } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Rect } from "react-native-svg";

import { boardLayouts } from "../../../core/bridge/board-layouts";
import { BoardSkeletonFrame } from "../BoardSkeletonFrame";

export function BoardListSkeleton({ target }: { target: string }) {
  const { dark } = useTheme();
  const { grey } = dark ? darkThemeColors : lightThemeColors;
  const { width } = useWindowDimensions();
  const fontsReady = isLoaded("BoardNeo400") && isLoaded("BoardNeo600");
  const layout = fontsReady ? boardLayouts.get(target, width, dark) : undefined;

  return (
    <BoardSkeletonFrame title={layout?.title} closeLabel="게시판 닫기">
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
      <View accessible accessibilityLabel="게시판 불러오는 중" style={{ flex: 1, justifyContent: "center", overflow: "hidden" }}>
        {layout?.rects.length ? (
          <Svg width="100%" height="100%">
            {layout.rects.map(({ x, y, width, height, radius, color }, index) => (
              <Rect key={index} x={x} y={y} width={width} height={height} rx={radius} fill={color} />
            ))}
          </Svg>
        ) : <ActivityIndicator />}
      </View>
    </BoardSkeletonFrame>
  );
}

const styles = StyleSheet.create({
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
