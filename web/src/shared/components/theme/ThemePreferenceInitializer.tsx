"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { THEME_EVENT } from "@pungdung/bridge-contract";

import { setNativeThemePreference } from "@/shared/lib/native-app-info";
import {
  applyThemePreferenceToDocumentRoot,
  getAppTheme,
  readThemePreferenceFromClientPersistence,
  readThemePreferenceFromDocumentCookie,
  writeThemePreferenceToDocumentCookie,
} from "@/shared/lib/theme-preference";

function syncTheme() {
  const theme = getAppTheme();
  if (theme?.preference) {
    applyThemePreferenceToDocumentRoot(theme.effectiveTheme);
    // SSR의 첫 렌더링에 사용할 사본만 남긴다.
    if (readThemePreferenceFromDocumentCookie() !== theme.preference) {
      writeThemePreferenceToDocumentCookie(theme.preference);
    }
    return;
  }
  const preference = readThemePreferenceFromClientPersistence();
  applyThemePreferenceToDocumentRoot(preference);
  if (theme) void setNativeThemePreference(preference, "initialize");
}

export function ThemePreferenceInitializer() {
  const pathname = usePathname();

  useEffect(() => {
    syncTheme();
    window.addEventListener(THEME_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_EVENT, syncTheme);
  }, [pathname]);

  return null;
}
