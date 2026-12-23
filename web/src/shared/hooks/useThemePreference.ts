"use client";

import { useEffect, useState } from "react";

import { THEME_EVENT } from "@pungdung/bridge-contract";

import { setNativeThemePreference } from "@/shared/lib/native-app-info";
import {
  applyThemePreferenceToDocumentRoot,
  type EffectiveTheme,
  getAppTheme,
  getDarkModeMediaQuery,
  readThemePreferenceFromClientPersistence,
  resolveEffectiveTheme,
  type ThemePreference,
  writeThemePreferenceToClientPersistence,
} from "@/shared/lib/theme-preference";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

export function useThemePreference() {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>("light");
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const mediaQuery = getDarkModeMediaQuery();
    const sync = () => {
      const theme = getAppTheme();
      const next = theme?.preference ?? readThemePreferenceFromClientPersistence();
      setPreferenceState(next);
      setEffectiveTheme(theme?.preference
        ? theme.effectiveTheme
        : resolveEffectiveTheme(next, mediaQuery?.matches ?? false));
    };
    sync();
    window.addEventListener(THEME_EVENT, sync);
    mediaQuery?.addEventListener("change", sync);
    return () => {
      window.removeEventListener(THEME_EVENT, sync);
      mediaQuery?.removeEventListener("change", sync);
    };
  }, []);

  async function setPreference(next: ThemePreference) {
    setSaveFailed(false);
    if (getRuntimeEnvironment() === "webview") {
      setSaving(true);
      const result = await setNativeThemePreference(next, "change");
      setSaving(false);
      if (result === "done") return;
      if (result === "failed" || getAppTheme()) {
        setSaveFailed(true);
        return;
      }
    }
    writeThemePreferenceToClientPersistence(next);
    applyThemePreferenceToDocumentRoot(next);
    setPreferenceState(next);
    setEffectiveTheme(resolveEffectiveTheme(next, getDarkModeMediaQuery()?.matches ?? false));
  }

  return { preference, effectiveTheme, setPreference, saveFailed, saving };
}
