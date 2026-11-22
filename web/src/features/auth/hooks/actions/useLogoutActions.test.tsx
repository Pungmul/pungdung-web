import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useLogoutActions } from "./useLogoutActions";
import { useLoginStore } from "../../store";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

it("클라이언트 정리, 쿼리와 로그인 상태 초기화 후 로그아웃한다", async () => {
  const client = new QueryClient();
  client.setQueryData(["private"], "cached");
  useLoginStore.getState().setLogin("email");
  localStorage.setItem("private", "cached");
  sessionStorage.setItem("private", "cached");
  const cleanup = vi.fn().mockResolvedValue(undefined);
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(cleanup), { wrapper });
  await act(() => result.current.logout());
  expect(cleanup).toHaveBeenCalledOnce();
  expect(client.getQueryData(["private"])).toBeUndefined();
  expect(useLoginStore.getState().isLoggedIn).toBe(false);
  expect(localStorage.getItem("private")).toBeNull();
  expect(sessionStorage.getItem("private")).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST", credentials: "include" });
  expect(push).toHaveBeenCalledWith("/login");
  fetchMock.mockRestore();
});

it("클라이언트 정리가 실패해도 인증 로그아웃을 요청한다", async () => {
  const client = new QueryClient();
  const cleanup = vi.fn().mockRejectedValue(new Error("storage failed"));
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(cleanup), { wrapper });
  await act(() => result.current.logout());
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST", credentials: "include" });
  expect(push).toHaveBeenCalledWith("/login");
  fetchMock.mockRestore();
  log.mockRestore();
});
