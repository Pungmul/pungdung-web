"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { useOnlineStatus } from "@/shared/hooks";
import { notifyOnlineRecovery } from "@/shared/lib/online-recovery";
import { shouldRefetchPostsAutomatically } from "@/shared/lib/postRecovery";

import { Button } from "./buttons";

const RECOVERY_CHECK_INTERVAL_MS = 15_000;

export function OfflineNotice() {
  const queryClient = useQueryClient();
  const browserOnline = useOnlineStatus();
  const wasOfflineRef = useRef(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [connectionVerified, setConnectionVerified] = useState(false);
  const isOnline = browserOnline || connectionVerified;

  useEffect(() => {
    setIsStandalone(window.matchMedia("(display-mode: standalone)").matches);
    const handleOffline = () => setConnectionVerified(false);
    window.addEventListener("offline", handleOffline);
    return () => window.removeEventListener("offline", handleOffline);
  }, []);

  const recoverActiveQueries = useCallback(() => {
    // 변경 이력을 읽는 WebView에서는 같은 목록을 먼저 조회하지 않는다.
    const recoverPosts = shouldRefetchPostsAutomatically();
    void queryClient.invalidateQueries({
      type: "active",
      predicate: (query) => recoverPosts || !query.meta?.nativeBoardSync,
    }).then(() => {
      notifyOnlineRecovery();
    });
  }, [queryClient]);

  const checkConnection = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/users/me", { cache: "no-store", ...(signal ? { signal } : {}) });
      if (!signal?.aborted) setConnectionVerified(response.ok);
    } catch {
      if (!signal?.aborted) setConnectionVerified(false);
    }
  }, []);

  useEffect(() => {
    if (browserOnline) return;
    const controller = new AbortController();
    void checkConnection(controller.signal);
    const interval = window.setInterval(() => void checkConnection(controller.signal), RECOVERY_CHECK_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [browserOnline, checkConnection]);

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (!wasOfflineRef.current) return;
    wasOfflineRef.current = false;
    recoverActiveQueries();
  }, [isOnline, recoverActiveQueries]);

  if (isOnline) return null;

  return (
    <div className="fixed inset-x-0 top-4 z-50 flex justify-center px-4 md:left-[100px] lg:left-[224px]">
      <div role="status" aria-live="polite" className="flex w-full items-center justify-between gap-4 rounded-lg bg-grey-800 bg-opacity-90 px-4 py-4 text-grey-100 shadow-lg">
        <div className="flex flex-col gap-3 text-sm md:text-base">
          <span className="font-medium">인터넷 연결 끊김</span>
          <span className="text-xs text-grey-100 text-opacity-80 md:text-sm">인터넷 연결을 확인해 주세요</span>
        </div>
        {isStandalone && (
          <Button type="button" className="h-fit w-auto shrink-0 px-2 py-1 text-sm" onClick={() => void checkConnection()}>
            다시 시도
          </Button>
        )}
      </div>
    </div>
  );
}
