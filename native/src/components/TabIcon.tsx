import {
  BOARD_ICON,
  CHAT_ICON_PATH,
  HOME_ICON_PATH,
  MY_PAGE_ICON_PATH,
  THUNDER_ICON_PATH,
} from "@pungdung/design-tokens";
import { useTheme } from "expo-router";
import type { ColorValue } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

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
