import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientApiError } from "@/core/api/client";

import { useAuthenticatedSocketConnectConfig } from "./useAuthenticatedSocketConnectConfig";
import { authQueries } from "../../queries";

function setup(error: ClientApiError | "pending") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(authQueries.token().queryKey, { accessToken: "cached-token" });
  vi.spyOn(client, "fetchQuery").mockImplementation(() => error === "pending" ? new Promise(() => {}) : Promise.reject(error));
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useAuthenticatedSocketConnectConfig(), { wrapper }).result;
}

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("useAuthenticatedSocketConnectConfig", () => {
  it("토큰 조회가 네트워크 오류면 캐시된 토큰으로 재연결한다", async () => {
    const result = setup(new ClientApiError({ status: 0, code: "NETWORK_ERROR", message: "offline" }));
    const config = await result.current();
    expect(config.headers?.Authorization).toBe("Bearer cached-token");
  });

  it("인증 거절에는 캐시된 토큰으로 우회하지 않는다", async () => {
    const result = setup(new ClientApiError({ status: 401, code: "AUTH", message: "unauthorized" }));
    await expect(result.current()).rejects.toThrow("unauthorized");
  });

  it("토큰 조회가 지연되면 3초 후 캐시된 토큰을 사용한다", async () => {
    vi.useFakeTimers();
    const result = setup("pending");
    const pending = result.current();
    await vi.advanceTimersByTimeAsync(3_000);
    const config = await pending;
    expect(config.headers?.Authorization).toBe("Bearer cached-token");
  });
});
