import { useSyncExternalStore } from "react";
import { session } from "../../session";
import { Tabs } from "expo-router";

export default function TabLayout() {
  const { hideTabs } = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarStyle: hideTabs ? { display: "none" } : undefined }} backBehavior="none">
      <Tabs.Screen name="index" options={{ title: "홈" }} />
      <Tabs.Screen name="lightning" options={{ title: "번개" }} />
      <Tabs.Screen name="board" options={{ title: "게시판" }} />
      <Tabs.Screen name="chat" options={{ title: "채팅" }} />
      <Tabs.Screen name="my-page" options={{ title: "내 정보" }} />
    </Tabs>
  );
}
