import AsyncStorage from "@react-native-async-storage/async-storage";
import { THEME_EVENT, type AppTheme } from "@pungdung/bridge-contract";
import { darkThemeColors, lightThemeColors } from "@pungdung/design-tokens";
import { DarkTheme, DefaultTheme } from "expo-router";

import { createThemeStore } from "./theme-store";

export const themeStore = createThemeStore(AsyncStorage);

function navigationTheme(dark: boolean) {
  const base = dark ? DarkTheme : DefaultTheme;
  const tokens = dark ? darkThemeColors : lightThemeColors;
  return {
    ...base,
    colors: {
      ...base.colors,
      background: tokens.background,
      card: tokens.background,
      text: tokens.grey[800],
      border: tokens.grey[200],
      primary: tokens.primary,
    },
  };
}

export const navigationThemes = { light: navigationTheme(false), dark: navigationTheme(true) };

export function themeScript(theme: AppTheme) {
  return `window.__pungdungTheme = ${JSON.stringify(theme)};
    window.dispatchEvent(new Event("${THEME_EVENT}")); true;`;
}
