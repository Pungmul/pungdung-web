import {
  BOARD_ICON,
  CHAT_ICON_PATH,
  HOME_ICON_PATH,
  MY_PAGE_ICON_PATH,
  THUNDER_ICON_PATH,
} from "@pungdung/design-tokens";
import { useTheme } from "expo-router";
import { useState } from "react";
import { type ColorValue, Image, StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { WEB_BASE_URL } from "../core/navigation/web-target";

const paths = {
  index: HOME_ICON_PATH,
  lightning: THUNDER_ICON_PATH,
  chat: CHAT_ICON_PATH,
  "my-page": MY_PAGE_ICON_PATH,
};

type TabIconProps = {
  name: keyof typeof paths | "board";
  color: ColorValue;
};

export function TabIcon({ name, color }: TabIconProps) {
  const background = useTheme().colors.card;
  return (
    <Svg width={24} height={24} viewBox="0 0 32 32" fill={color} stroke={color}>
      {name === "board" ? (
        <>
          <Rect {...BOARD_ICON.back} />
          <Rect {...BOARD_ICON.gap} fill={background} stroke={background} />
          <Rect {...BOARD_ICON.front} />
          {BOARD_ICON.lines.map((d) => (
            <Path key={d} d={d} stroke={background} strokeWidth={2} strokeLinecap="round" />
          ))}
        </>
      ) : (
        <Path
          d={paths[name]}
          fillRule={name === "lightning" ? "nonzero" : "evenodd"}
          strokeWidth={name === "lightning" ? 2.5 : 1}
        />
      )}
    </Svg>
  );
}

type ProfileTabIconProps = {
  url: string;
  color: ColorValue;
  focused: boolean;
};

export function ProfileTabIcon({ url, color, focused }: ProfileTabIconProps) {
  const [loaded, setLoaded] = useState(false);
  return (
    <View style={{ width: 24, height: 24 }}>
      {!loaded && <TabIcon name="my-page" color={color} />}
      <Image
        accessible={false}
        source={{ uri: new URL(url, WEB_BASE_URL).href }}
        resizeMode="cover"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
        style={{
          ...StyleSheet.absoluteFill,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: color,
          opacity: loaded ? (focused ? 1 : 0.6) : 0,
        }}
      />
    </View>
  );
}
