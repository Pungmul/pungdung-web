"use client";

import { useEffect } from "react";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { hasLocationConsent, requestLocationConsent, useLocationConsent } from "./consent";
import { locationStore } from "../store/locationStore";

export function useLocationConsentOnEntry() {
  const username = useLocationConsent((state) => state.username);

  useEffect(() => {
    if (!username) return;

    let disposed = false;
    let ownedPrompt: ReturnType<typeof useLocationConsent.getState>["prompt"] = null;

    async function enter() {
      const { paused, prompt } = useLocationConsent.getState();
      if (paused || hasLocationConsent() || prompt) return;
      const decision = requestLocationConsent();
      ownedPrompt = useLocationConsent.getState().prompt;
      if (!(await decision) || disposed || window.__pungdungActivation === 0) return;

      // 기기 권한을 거절하면 학교 기준을 유지하고 내 위치 버튼에서 다시 시도한다.
      await locationStore.getState().requestGpsPosition().catch(() => null);
    }

    // 미리 로드한 앱 탭은 사용자가 처음 열었을 때만 안내한다.
    if (window.__pungdungActivation === 0) {
      window.addEventListener(APP_ACTIVE_EVENT, enter, { once: true });
    } else {
      void enter();
    }

    return () => {
      disposed = true;
      window.removeEventListener(APP_ACTIVE_EVENT, enter);
      if (ownedPrompt && useLocationConsent.getState().prompt === ownedPrompt) {
        useLocationConsent.setState({ prompt: null });
        ownedPrompt.resolve(false);
      }
    };
  }, [username]);
}
