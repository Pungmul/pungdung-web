import { darkThemeColors, lightThemeColors, tabBarShadowColor } from "@pungdung/design-tokens";
import { Tabs, useTheme } from "expo-router";
import { useSyncExternalStore } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { ProfileTabIcon, TabIcon } from "../../components/TabIcon";
import { session } from "../../session";

const TAB_BAR_HEIGHT = 56;
const BOTTOM_INSET_REDUCTION = 8;
const TAB_CONTENT_OFFSET = 4;
const SHADOW_HEIGHT = 8;

function TabBarShadow() {
  return (
    <Svg width="100%" height={SHADOW_HEIGHT} style={{ position: "absolute", top: -SHADOW_HEIGHT }}>
      <Defs>
        <LinearGradient id="tabShadow" x1="0%" y1="100%" x2="0%" y2="0%">
          <Stop offset="0%" stopColor={tabBarShadowColor} stopOpacity={0.1} />
          <Stop offset="45%" stopColor={tabBarShadowColor} stopOpacity={0.06} />
          <Stop offset="100%" stopColor={tabBarShadowColor} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#tabShadow)" />
    </Svg>
  );
}

const tabs = [
  { name: "index", title: "홈" },
  { name: "lightning", title: "번개" },
  { name: "board", title: "게시판" },
  { name: "chat", title: "채팅" },
  { name: "my-page", title: "내 정보" },
] as const;

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  const bottomInset = Math.max(0, bottom - BOTTOM_INSET_REDUCTION);
  const colors = useTheme().dark ? darkThemeColors : lightThemeColors;
  const hideTabs = useSyncExternalStore(session.subscribe, () => session.getSnapshot().hideTabs);
  const profile = useSyncExternalStore(session.subscribe, () => session.getSnapshot().snapshot.profile);
  const profileImageUrl = profile?.profileImageUrl;
  return (
    <Tabs
      backBehavior="none"
      screenOptions={{
        headerShown: false,
        tabBarStyle: hideTabs ? { display: "none" } : {
          height: TAB_BAR_HEIGHT + bottomInset,
          paddingTop: TAB_CONTENT_OFFSET,
          paddingBottom: Math.max(0, bottomInset - TAB_CONTENT_OFFSET),
          backgroundColor: colors.background,
          borderTopWidth: 0,
          elevation: 0,
        },
        tabBarBackground: TabBarShadow,
        tabBarLabelPosition: "below-icon",
        tabBarIconStyle: { width: 24, height: 24, marginTop: 3, marginBottom: 2 },
        tabBarActiveTintColor: colors.grey[800],
        tabBarInactiveTintColor: colors.grey[400],
        tabBarLabelStyle: { fontSize: 9, lineHeight: 14, fontWeight: "400" },
      }}
    >
      {tabs.map(({ name, title }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarIcon: ({ color, focused }) => name === "my-page" && profileImageUrl ? (
              <ProfileTabIcon key={profileImageUrl} url={profileImageUrl} color={color} focused={focused} />
            ) : (
              <TabIcon name={name} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
