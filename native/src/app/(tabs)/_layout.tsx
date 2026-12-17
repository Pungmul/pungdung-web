import { darkThemeColors, lightThemeColors, tabBarShadowColor } from "@pungdung/design-tokens";
import { useTheme } from "expo-router";
import { TabSlot, TabTrigger, useTabsWithTriggers } from "expo-router/ui";
import { selectionAsync } from "expo-haptics";
import { Keyboard, StyleSheet, Text, View } from "react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { ProfileTabIcon, TabIcon } from "../../components/TabIcon";
import { TabPreloadContext, useTabPreload } from "../../navigation/tab-preload";
import { TabBarHeightContext, getTabBarLayout } from "../../navigation/tab-bar";
import { session } from "../../session";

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

const triggers = tabs.map(({ name }) => ({
  type: "internal" as const,
  name,
  href: name === "index" ? "/" as const : `/${name}` as const,
}));

export default function TabLayout() {
  const preload = useTabPreload();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const { bottom } = useSafeAreaInsets();
  const colors = useTheme().dark ? darkThemeColors : lightThemeColors;
  const hideTabs = useSyncExternalStore(session.subscribe, () => session.getSnapshot().hideTabs);
  const profile = useSyncExternalStore(session.subscribe, () => session.getSnapshot().snapshot.profile);
  const profileImageUrl = profile?.profileImageUrl;
  const { state, navigation, NavigationContent } = useTabsWithTriggers({
    triggers, backBehavior: "none", activityEnabled: false,
  });
  const activeTab = state.routes[state.index];
  const stack = activeTab?.state;
  const screen = stack?.routes[stack.index ?? 0]?.name;
  const { barHeight, bottomInset, inDetail } = getTabBarLayout(bottom, activeTab?.name, screen);
  const next = triggers.find(trigger => trigger.href === preload.next)?.name;
  useEffect(() => {
    if (next && !state.routes.some(route => route.name === next)) navigation.preload(next);
  }, [navigation, next, state.routes]);

  return (
    <NavigationContent>
      <TabPreloadContext.Provider value={preload}>
        {/* 상세 화면에서도 탭 루트의 높이를 유지해 숨은 WebView까지 다시 배치하지 않는다. */}
        <TabBarHeightContext.Provider value={hideTabs || keyboard ? 0 : barHeight}>
          {/* iOS에서 display: none으로 숨기면 WebView가 다시 로드된다. */}
          <TabSlot
            detachInactiveScreens={false}
            style={{ flex: 1 }}
            renderFn={(descriptor, { isFocused }) => (
              <View
                style={[StyleSheet.absoluteFill, { opacity: isFocused ? 1 : 0 }]}
                pointerEvents={isFocused ? "auto" : "none"}
                accessibilityElementsHidden={!isFocused}
                importantForAccessibility={isFocused ? "auto" : "no-hide-descendants"}
              >
                {descriptor.render()}
              </View>
            )}
          />
        </TabBarHeightContext.Provider>
      </TabPreloadContext.Provider>
      {!hideTabs && !keyboard && (
        <View
          pointerEvents={inDetail ? "none" : "auto"}
          accessibilityElementsHidden={inDetail}
          importantForAccessibility={inDetail ? "no-hide-descendants" : "auto"}
          style={{
            position: "absolute", bottom: 0, left: 0, right: 0,
            opacity: inDetail ? 0 : 1,
            flexDirection: "row",
            height: barHeight,
            paddingTop: TAB_CONTENT_OFFSET,
            paddingBottom: Math.max(0, bottomInset - TAB_CONTENT_OFFSET),
            backgroundColor: colors.background,
          }}
        >
          <TabBarShadow />
          {tabs.map(({ name, title }) => {
            const focused = activeTab?.name === name;
            const color = colors.grey[focused ? 800 : 400];
            return (
              <TabTrigger
                key={name}
                name={name}
                onPress={() => {
                  if (!focused) void selectionAsync().catch(() => {});
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={title}
                style={{ flex: 1, alignItems: "center", paddingTop: 12 - TAB_CONTENT_OFFSET, gap: 2 }}
              >
                {name === "my-page" && profileImageUrl ? (
                  <ProfileTabIcon key={profileImageUrl} url={profileImageUrl} color={color} focused={focused} />
                ) : (
                  <TabIcon name={name} color={color} />
                )}
                <Text style={{ color, fontSize: 9, lineHeight: 14 }}>{title}</Text>
              </TabTrigger>
            );
          })}
        </View>
      )}
    </NavigationContent>
  );
}
