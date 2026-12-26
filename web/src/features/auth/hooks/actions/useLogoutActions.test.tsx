import type { ReactNode } from "react";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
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
  localStorage.setItem("pungdung:location-terms:1:member", "history");
  localStorage.setItem("pungdung:socket-worker-generation", "previous");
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
  expect(localStorage.getItem("pungdung:location-terms:1:member")).toBe("history");
  expect(localStorage.getItem("pungdung:socket-worker-generation")).toBe("previous");
  expect(sessionStorage.getItem("private")).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST", credentials: "include", signal: expect.any(AbortSignal) }));
  expect(push).toHaveBeenCalledWith("/login");
  fetchMock.mockRestore();
});

it("응답이 없는 로그아웃 요청을 중단하고 재시도한다", async () => {
  vi.useFakeTimers();
  const client = new QueryClient();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  const clear = vi.fn().mockResolvedValue(undefined);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(vi.fn().mockResolvedValue(undefined), clear), { wrapper });
  let first: Promise<boolean>;
  act(() => { first = result.current.logout(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
  expect(await first!).toBe(false);
  const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal;
  expect(signal?.aborted).toBe(true);
  expect(clear).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  await act(async () => { expect(await result.current.logout()).toBe(true); });
  expect(clear).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledOnce();
  fetchMock.mockRestore();
  log.mockRestore();
  vi.useRealTimers();
});

it("로그아웃 API가 실패하면 전파와 캐시 삭제를 미루고 재시도 성공 시 완료한다", async () => {
  const client = new QueryClient();
  const after = vi.fn().mockResolvedValue(undefined);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(vi.fn().mockResolvedValue(undefined), after), { wrapper });
  let first = true;
  await act(async () => { first = await result.current.logout(); });
  expect(first).toBe(false);
  expect(push).not.toHaveBeenCalled();
  expect(after).not.toHaveBeenCalled();
  expect(localStorage.getItem("pungdung:session-logout")).toBeNull();
  await act(async () => { expect(await result.current.logout()).toBe(true); });
  expect(after).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledWith("/login");
  fetchMock.mockRestore();
  log.mockRestore();
});

it("소켓 종료 실패를 재시도하는 동안 기존 로그아웃 표식을 유지한다", async () => {
  const client = new QueryClient();
  const cleanup = vi.fn().mockRejectedValueOnce(new Error("socket failed")).mockResolvedValue(undefined);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(cleanup), { wrapper });
  await act(async () => { expect(await result.current.logout()).toBe(false); });
  const marker = localStorage.getItem("pungdung:session-logout");
  expect(marker).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
  fetchMock.mockImplementationOnce(async () => {
    expect(localStorage.getItem("pungdung:session-logout")).toBe(marker);
    return new Response(null, { status: 200 });
  });
  await act(async () => { expect(await result.current.logout()).toBe(true); });
  expect(push).toHaveBeenCalledOnce();
  fetchMock.mockRestore();
  log.mockRestore();
});

it("캐시 삭제 실패 시 완료하지 않고 재시도 시 다시 삭제한다", async () => {
  const client = new QueryClient();
  const clear = vi.fn().mockRejectedValueOnce(new Error("cache failed")).mockResolvedValue(undefined);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(vi.fn().mockResolvedValue(undefined), clear), { wrapper });
  await act(async () => { expect(await result.current.logout()).toBe(false); });
  expect(push).not.toHaveBeenCalled();
  await act(async () => { expect(await result.current.logout()).toBe(true); });
  expect(clear).toHaveBeenCalledTimes(2);
  expect(push).toHaveBeenCalledOnce();
  fetchMock.mockRestore();
  log.mockRestore();
});


it("로그아웃 API가 성공한 뒤 storage 이벤트를 남기고 캐시를 삭제한다", async () => {
  const client = new QueryClient();
  const before = vi.fn().mockResolvedValue(undefined);
  const after = vi.fn().mockImplementation(async () => {
    expect(localStorage.getItem("pungdung:session-logout")).toBeTruthy();
  });
  let finish: (response: Response) => void = () => {};
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(before, after), { wrapper });
  let logout: Promise<boolean>;
  act(() => { logout = result.current.logout(); });
  expect(before).toHaveBeenCalledOnce();
  expect(after).not.toHaveBeenCalled();
  expect(localStorage.getItem("pungdung:session-logout")).toBeNull();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  await act(async () => { finish(new Response(null, { status: 200 })); await logout; });
  expect(after).toHaveBeenCalledOnce();
  fetchMock.mockRestore();
});

it("캐시 정리를 진행하고 소켓 종료 후 로그인 화면으로 이동한다", async () => {
  const client = new QueryClient();
  let finish = () => {};
  const cleanup = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const clear = vi.fn().mockResolvedValue(undefined);
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useLogoutActions(cleanup, clear), { wrapper });
  let pending: Promise<boolean>;
  act(() => { pending = result.current.logout(); });
  await waitFor(() => expect(clear).toHaveBeenCalledOnce());
  expect(push).not.toHaveBeenCalled();
  await act(async () => { finish(); await pending; });
  expect(push).toHaveBeenCalledWith("/login");
  fetchMock.mockRestore();
});
