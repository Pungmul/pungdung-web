"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { useLoginStore } from "../../store";

export function useLogoutActions(beforeLogout?: () => Promise<void>) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const logout = useCallback(async () => {
    const cleanup = beforeLogout?.().catch((error: unknown) => {
      console.error("로그아웃 정리 실패:", error);
    });
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      useLoginStore.getState().setLogout();
      localStorage.clear();
      sessionStorage.clear();
    } catch (error) {
      console.error("로그아웃 상태 초기화 실패:", error);
    }

    try {
      const results = await Promise.allSettled([
        cleanup,
        fetch("/api/auth/logout", { method: "POST", credentials: "include" }),
      ]);
      for (const result of results) {
        if (result.status === "rejected") console.error("로그아웃 요청 실패:", result.reason);
      }
    } catch (error) {
      console.error("로그아웃 요청 실패:", error);
    } finally {
      router.push("/login");
    }
  }, [beforeLogout, router, queryClient]);

  return { logout };
}
