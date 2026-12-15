import { resolveEffectiveTheme } from "@pungdung/bridge-contract";
import { Stack, ThemeProvider } from "expo-router";
import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";

import { ToastHost } from "../components/ToastHost";
import { navigationThemes, themeStore } from "../theme";

export const unstable_settings = { anchor: "(tabs)" };

export default function RootLayout() {
  const preference = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot);
  const scheme = useColorScheme();
  if (preference === undefined) return null;

  const effective = resolveEffectiveTheme(preference ?? "system", scheme === "dark");
  return (
    <ThemeProvider value={navigationThemes[effective]}>
      <Stack screenOptions={{ headerShown: false, statusBarStyle: effective === "dark" ? "light" : "dark" }} />
      <ToastHost />
    </ThemeProvider>
  );
}
