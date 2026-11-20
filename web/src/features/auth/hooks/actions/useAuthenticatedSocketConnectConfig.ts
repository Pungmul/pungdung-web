"use client";

import { useCallback } from "react";

import { useQueryClient } from "@tanstack/react-query";

import type { SocketConfig } from "@pungdung/worker-socket-bridge/protocol";

import { ClientApiError } from "@/core/api/client";
import { createAuthenticatedSocketConfig } from "@/core/config/socket";

import { authQueries } from "../../queries";

export function useAuthenticatedSocketConnectConfig() {
  const queryClient = useQueryClient();

  return useCallback(async (): Promise<SocketConfig> => {
    const tokenQuery = authQueries.token();
    const cachedToken = queryClient.getQueryData(tokenQuery.queryKey);
    const refresh = queryClient.fetchQuery({ ...tokenQuery, staleTime: 0, retry: false });
    const timeoutError = new Error("Socket token refresh timed out");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const token = await (cachedToken?.accessToken
      ? Promise.race([
          refresh,
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => reject(timeoutError), 3_000);
          }),
        ])
      : refresh
    ).catch((error: unknown) => {
      if (
        cachedToken?.accessToken &&
        (error === timeoutError ||
          (error instanceof ClientApiError && (error.status === 0 || error.status >= 500)))
      ) {
        return cachedToken;
      }
      throw error;
    }).finally(() => clearTimeout(timer));

    if (!token?.accessToken) {
      throw new Error("No access token available for socket reconnect");
    }

    return createAuthenticatedSocketConfig(token.accessToken);
  }, [queryClient]);
}
