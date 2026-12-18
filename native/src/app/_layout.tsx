import { resolveEffectiveTheme } from "@pungdung/bridge-contract";
import { ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";

import { WebStack } from "../components/WebStack";
import { TabPreloadProvider } from "../components/TabPreloadProvider";
import { ToastHost } from "../shared/toast/ToastHost";
import { UpdateGate } from "../components/UpdateGate";
import { navigationThemes, themeStore } from "../shared/theme";

export const unstable_settings = { anchor: "(tabs)" };

export default function RootLayout() {
  const preference = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot);
  const scheme = useColorScheme();
  if (preference === undefined) return null;

  const effective = resolveEffectiveTheme(preference ?? "system", scheme === "dark");
  return (
    <ThemeProvider value={navigationThemes[effective]}>
      <StatusBar style={effective === "dark" ? "light" : "dark"} />
      <TabPreloadProvider>
        <WebStack />
        <ToastHost />
      </TabPreloadProvider>
      <UpdateGate />
    </ThemeProvider>
  );
}
