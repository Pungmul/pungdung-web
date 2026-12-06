"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { SHARED_WORKER_GENERATION_KEY } from "@pungdung/worker-socket-bridge";

import { useLoginStore } from "../../store";

export const LOGOUT_EVENT_KEY = "pungdung:session-logout";
const LOGOUT_REQUEST_TIMEOUT_MS = 3_000;

export function useLogoutActions(beforeLogout?: () => Promise<void>, afterLogout?: () => Promise<void>) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const logout = useCallback(async () => {
    let localCleanupSucceeded = false;
    const cleanup = beforeLogout
      ? beforeLogout().then(() => true).catch((error: unknown) => {
          console.error("로그아웃 정리 실패:", error);
          return false;
        })
      : Promise.resolve(true);
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      useLoginStore.getState().setLogout();
      const workerGeneration = localStorage.getItem(SHARED_WORKER_GENERATION_KEY);
      const previousLogoutEvent = localStorage.getItem(LOGOUT_EVENT_KEY);
      localStorage.clear();
      if (workerGeneration) localStorage.setItem(SHARED_WORKER_GENERATION_KEY, workerGeneration);
      if (previousLogoutEvent) localStorage.setItem(LOGOUT_EVENT_KEY, previousLogoutEvent);
      sessionStorage.clear();
      localCleanupSucceeded = true;
    } catch (error) {
      console.error("로그아웃 상태 초기화 실패:", error);
    }

    let serverLogoutSucceeded = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LOGOUT_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "include", signal: controller.signal })
        .finally(() => clearTimeout(timeout));
      if (!response.ok) throw new Error("로그아웃 요청 실패");
      localStorage.setItem(LOGOUT_EVENT_KEY, `${Date.now()}-${Math.random()}`);
      await afterLogout?.();
      serverLogoutSucceeded = true;
    } catch (error) {
      console.error("로그아웃 요청 실패:", error);
    }
    const cleanupSucceeded = await cleanup;
    if (!localCleanupSucceeded || !serverLogoutSucceeded || !cleanupSucceeded) return false;
    router.push("/login");
    return true;
  }, [afterLogout, beforeLogout, router, queryClient]);

  return { logout };
}
