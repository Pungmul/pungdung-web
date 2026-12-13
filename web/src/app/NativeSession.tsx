"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { APP_ACTIVE_EVENT, isAuthSnapshot, UNKNOWN_SESSION } from "@pungdung/bridge-contract";

import { syncNativeSession } from "@/shared/lib/native-app-info";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

export function NativeSession() {
  const pathname = usePathname();

  useEffect(() => {
    if (getRuntimeEnvironment() !== "webview" || pathname === "/logout") return;
    let pending: AbortController | undefined;
    async function verify() {
      const activation = window.__pungdungActivation;
      if (!activation) return;
      pending?.abort();
      const request = new AbortController();
      pending = request;
      const snapshot: unknown = await fetch("/api/auth/session", {
        cache: "no-store",
        signal: request.signal,
      }).then((response) => response.ok ? response.json() : UNKNOWN_SESSION)
        .catch(() => UNKNOWN_SESSION);
      if (request.signal.aborted || !isAuthSnapshot(snapshot)) return;
      await syncNativeSession(activation, snapshot).catch(() => {
        console.warn("앱에 로그인 상태를 전달하지 못했습니다.");
      });
    }
    void verify();
    window.addEventListener(APP_ACTIVE_EVENT, verify);
    window.addEventListener("online", verify);
    return () => {
      pending?.abort();
      window.removeEventListener(APP_ACTIVE_EVENT, verify);
      window.removeEventListener("online", verify);
    };
  }, [pathname]);

  return null;
}
