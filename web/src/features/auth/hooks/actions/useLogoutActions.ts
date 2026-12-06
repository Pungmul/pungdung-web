"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { SHARED_WORKER_GENERATION_KEY } from "@pungdung/worker-socket-bridge";

import { useLoginStore } from "../../store";

export const LOGOUT_EVENT_KEY = "pungdung:session-logout";

export function useLogoutActions(beforeLogout?: () => Promise<void>, afterLogout?: () => Promise<void>) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const logout = useCallback(async () => {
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
      localStorage.clear();
      if (workerGeneration) localStorage.setItem(SHARED_WORKER_GENERATION_KEY, workerGeneration);
      sessionStorage.clear();
    } catch (error) {
      console.error("로그아웃 상태 초기화 실패:", error);
    }

    try {
      const response = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("로그아웃 요청 실패");
      try {
        localStorage.setItem(LOGOUT_EVENT_KEY, `${Date.now()}-${Math.random()}`);
      } catch (error) {
        console.error("로그아웃 전파 실패:", error);
      }
      const results = await Promise.allSettled([afterLogout?.()]);
      for (const result of results) {
        if (result.status === "rejected") console.error("로그아웃 요청 실패:", result.reason);
      }
    } catch (error) {
      console.error("로그아웃 요청 실패:", error);
    } finally {
      if (await cleanup) router.push("/login");
    }
  }, [afterLogout, beforeLogout, router, queryClient]);

  return { logout };
}
