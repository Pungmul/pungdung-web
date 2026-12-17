import { resolveEffectiveTheme } from "@pungdung/bridge-contract";
import { ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";

import { WebStack } from "../components/WebStack";
import { ToastHost } from "../components/ToastHost";
import { UpdateGate } from "../components/UpdateGate";
import { navigationThemes, themeStore } from "../theme";

export const unstable_settings = { anchor: "(tabs)" };

export default function RootLayout() {
  const preference = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot);
  const scheme = useColorScheme();
  if (preference === undefined) return null;

  const effective = resolveEffectiveTheme(preference ?? "system", scheme === "dark");
  return (
    <ThemeProvider value={navigationThemes[effective]}>
      <StatusBar style={effective === "dark" ? "light" : "dark"} />
      <WebStack />
      <ToastHost />
      <UpdateGate />
    </ThemeProvider>
  );
}
