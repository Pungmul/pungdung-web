"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { APP_ACTIVE_EVENT, type AppSnapshot, isAppSnapshot, UNKNOWN_SESSION } from "@pungdung/bridge-contract";

import { getQueryClient } from "@/core/config/queryClient";

import { syncNativeSession } from "@/shared/lib/native-app-info";
import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

import { myPageQueries } from "@/features/my-page/queries";

function syncCachedProfile({ auth, profile }: AppSnapshot, resumed: boolean) {
  if (auth.status !== "authenticated" || !profile) return;

  // 수정 화면과 복귀한 마이페이지의 웹뷰는 서로 다른 캐시를 사용한다.
  const client = getQueryClient();
  const { queryKey } = myPageQueries.info();
  const cached = client.getQueryState(queryKey);
  const member = cached?.data;
  const fullFilePath = profile.profileImageUrl ?? "";
  if (!member || member.username !== auth.username) return;
  if (resumed) {
    // 패명과 동아리 등은 세션 사본에 포함하지 않는다.
    void client.invalidateQueries({ queryKey, type: "active" }, { cancelRefetch: false });
  }
  if (member.profile.fullFilePath === fullFilePath) return;

  client.setQueryData(queryKey, {
    ...member,
    profile: { ...member.profile, fullFilePath },
  }, { updatedAt: cached.dataUpdatedAt });
}

export function NativeSession() {
  const pathname = usePathname();

  useEffect(() => {
    if (getRuntimeEnvironment() !== "webview" || pathname === "/logout") return;
    let pending: AbortController | undefined;
    async function verify(event?: Event) {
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
      if (request.signal.aborted || activation !== window.__pungdungActivation || !isAppSnapshot(snapshot)) return;
      if (pathname === "/my-page") syncCachedProfile(snapshot, event instanceof CustomEvent && event.detail === true);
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
