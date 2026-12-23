import { QueryClientProvider } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/core/config/queryClient";

import { locationQueryKeys, locationStore } from "@/features/location";

import { useSyncUserLocation } from "./useSyncUserLocation";

const bridge = vi.hoisted(() => ({ getCurrentLocation: vi.fn(), requestLocationPermission: vi.fn() }));
vi.mock("@/shared/lib/native-app-info", () => ({ getNativeLocationBridge: async () => bridge }));
vi.mock("@/features/club", () => ({
  clubQueries: { list: () => ({ queryKey: ["clubs"], queryFn: async () => [] }) },
}));
vi.mock("@/features/my-page", () => ({
  myPageQueries: { info: () => ({ queryKey: ["member"], queryFn: async () => ({}) }) },
}));

const position = { latitude: 37.5572, longitude: 126.925 };

describe("번개 탭 첫 진입 위치 복원", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
    window.__pungdungActivation = 7;
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    locationStore.setState(locationStore.getInitialState());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.__pungdungActivation;
  });

  it("서버 위치를 기다리지 않고 활성 탭에 먼저 GPS를 표시하고 응답 후 한 번만 저장한다", async () => {
    window.__pungdungActivation = 0;
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    const request = vi.fn((_url: string, init: RequestInit) =>
      init.method === "GET" ? pending : Promise.resolve(Response.json({
        code: "OK", message: "OK", isSuccess: true, response: null,
      }))
    );
    vi.stubGlobal("fetch", request);
    const client = makeQueryClient();
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(request).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();

    window.__pungdungActivation = 8;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(position));
    expect(request).toHaveBeenCalledOnce();
    finish(Response.json({ code: "OK", message: "OK", isSuccess: true, response: null }));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(request.mock.calls[1]?.[1].method).toBe("POST");
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(8);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
  });

  it("사전 로딩 때 위치가 비어 있어도 홈이 저장한 좌표를 탭 진입 때 다시 읽고 중복 저장하지 않는다", async () => {
    window.__pungdungActivation = 0;
    const client = makeQueryClient();
    client.setQueryData(locationQueryKeys.user(), null);
    const request = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({ code: "OK", message: "OK", isSuccess: true, response: init.method === "GET" ? position : null })
    );
    vi.stubGlobal("fetch", request);
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(request).not.toHaveBeenCalled();

    window.__pungdungActivation = 8;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("gps"));
    await waitFor(() => expect(client.getQueryData(locationQueryKeys.user())).toEqual(position));
    expect(request.mock.calls.map(([, init]) => init.method)).toEqual(["GET"]);
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(8);
  });

  it("활성화 이벤트 뒤에 화면이 준비돼도 빈 캐시 대신 서버의 최신 위치를 조회한다", async () => {
    const client = makeQueryClient();
    client.setQueryData(locationQueryKeys.user(), { latitude: null, longitude: null });
    const request = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({ code: "OK", message: "OK", isSuccess: true, response: init.method === "GET" ? position : null })
    );
    vi.stubGlobal("fetch", request);
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(client.getQueryData(locationQueryKeys.user())).toEqual(position));
    expect(request.mock.calls.map(([, init]) => init.method)).toEqual(["GET"]);
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(7);
  });

  it.each(["웹", "PWA"])("%s에서 만료된 위치 캐시로 재진입하면 최신 서버 위치와 비교해 저장한다", async (host) => {
    delete window.__pungdungActivation;
    vi.stubGlobal("navigator", {
      userAgent: "Mobile Safari", standalone: host === "PWA",
      geolocation: { getCurrentPosition: vi.fn((success) => success({ coords: position })) },
    });
    const client = makeQueryClient();
    client.setQueryData(locationQueryKeys.user(), position, { updatedAt: Date.now() - 6 * 60_000 });
    const serverPosition = { ...position, latitude: 37.6 };
    const request = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({ code: "OK", message: "OK", isSuccess: true,
        response: init.method === "GET" ? serverPosition : null })
    );
    vi.stubGlobal("fetch", request);
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(request.mock.calls.map(([, init]) => init.method)).toEqual(["GET", "POST"]));
    expect(JSON.parse(String(request.mock.calls[1]?.[1].body))).toEqual(position);
  });

  it.each(["웹", "PWA"])("%s에서 저장이 5초 넘게 걸려도 GPS를 다시 요청하지 않고 마커를 유지한다", async (host) => {
    delete window.__pungdungActivation;
    vi.useFakeTimers({ toFake: ["Date"] });
    const getCurrentPosition = vi.fn()
      .mockImplementationOnce((success) => success({ coords: position }))
      .mockImplementation((_, failure) => failure({ code: 3, message: "timeout" }));
    vi.stubGlobal("navigator", {
      userAgent: "Mobile Safari", standalone: host === "PWA",
      geolocation: { getCurrentPosition },
    });
    const client = makeQueryClient();
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "POST") vi.setSystemTime(Date.now() + 5100);
      return Response.json({ code: "OK", message: "OK", isSuccess: true, response: null });
    });
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(client.getQueryData(locationQueryKeys.user())).toEqual(position));
    expect(getCurrentPosition).toHaveBeenCalledOnce();
    expect(locationStore.getState()).toMatchObject({ currentLocation: position, locationSource: "gps" });
  });

  it("같은 탭에서 이동한 위치는 한 번만 저장하고 출발점에 복귀하면 다시 저장한다", async () => {
    const destination = { ...position, latitude: 37.57 };
    const writes: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "POST") writes.push(JSON.parse(String(init.body)));
      return Response.json({ code: "OK", message: "OK", isSuccess: true,
        response: init.method === "GET" ? position : null });
    });
    const client = makeQueryClient();
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(position));
    for (const [index, next] of [destination, destination, position].entries()) {
      bridge.getCurrentLocation.mockResolvedValue({ ok: true, position: next });
      window.__pungdungActivation = 8 + index;
      window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
      await waitFor(() => expect(bridge.getCurrentLocation).toHaveBeenCalledTimes(index + 2));
      await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(next));
    }
    await waitFor(() => expect(writes).toEqual([destination, position]));
  });

  it.each([
    { host: "웹", state: "prompt", reads: 0 },
    { host: "PWA", state: "prompt", reads: 0 },
    { host: "웹", state: "denied", reads: 0 },
    { host: "웹", state: "granted", reads: 1 },
  ])("저장 위치 조회 실패 시 $host 권한이 $state 이면 GPS를 $reads회 조회하고 저장하지 않는다", async ({ host, state, reads }) => {
    delete window.__pungdungActivation;
    const query = vi.fn().mockResolvedValue({ state });
    const getCurrentPosition = vi.fn((resolve) => resolve({ coords: position }));
    vi.stubGlobal("navigator", {
      userAgent: "Mobile Safari", standalone: host === "PWA",
      permissions: { query }, geolocation: { getCurrentPosition },
    });
    const fetchLocation = vi.fn(async () =>
      Response.json({ code: "ERR", message: "오류", isSuccess: false, response: null }, { status: 500 })
    );
    vi.stubGlobal("fetch", fetchLocation);
    const client = makeQueryClient();
    client.setQueryDefaults(locationQueryKeys.user(), { retry: false });
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });

    await waitFor(() => expect(query).toHaveBeenCalledWith({ name: "geolocation" }));
    if (reads) await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(position));
    expect(getCurrentPosition).toHaveBeenCalledTimes(reads);
    expect(fetchLocation).toHaveBeenCalledOnce();
  });

  it("사전 로딩한 탭을 나중에 열어도 그 화면의 GPS를 조회하고 다시 활성화되면 새 좌표를 받는다", async () => {
    window.__pungdungActivation = 0;
    const fetchLocation = vi.fn(async () =>
      Response.json({ code: "OK", message: "OK", isSuccess: true, response: position })
    );
    vi.stubGlobal("fetch", fetchLocation);
    const client = makeQueryClient();
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();

    window.__pungdungActivation = 8;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("gps"));
    const next = { ...position, latitude: 37.5573 };
    bridge.getCurrentLocation.mockResolvedValueOnce({ ok: true, position: next });
    window.__pungdungActivation = 9;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(next));
    expect(fetchLocation).toHaveBeenCalledOnce();
    expect(bridge.getCurrentLocation.mock.calls).toEqual([[8], [9]]);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
  });

  it("이전 탭의 응답을 기다리는 중에 다시 진입해도 새 요청을 막거나 새 좌표를 지우지 않는다", async () => {
    let finish!: (result: { ok: boolean; position: typeof position }) => void;
    bridge.getCurrentLocation.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    vi.stubGlobal("fetch", async () => Response.json({ code: "OK", message: "OK", isSuccess: true, response: position }));
    const client = makeQueryClient();
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(bridge.getCurrentLocation).toHaveBeenCalledWith(7));
    window.__pungdungActivation = 10;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("gps"));
    finish({ ok: true, position: { ...position, latitude: 37.55 } });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(locationStore.getState().currentLocation).toEqual(position);
    expect(locationStore.getState().error).toBeNull();
  });

  it.each([
    { scenario: "저장된 위치가 없으면 GPS를 표시하고 한 번 저장한다", response: null, status: 200, writes: 1 },
    { scenario: "서버에 같은 위치가 있어도 GPS로 확인하고 중복 저장하지 않는다", response: position, status: 200, writes: 0 },
    { scenario: "위치 서버 오류가 나도 GPS를 표시하고 저장은 보류한다", response: null, status: 500, writes: 0 },
  ])("$scenario", async ({ response, status, writes }) => {
    const fetchLocation = vi.fn(async (_url: string, init: RequestInit) =>
      Response.json({ code: "OK", message: "OK", isSuccess: status === 200,
        response: init.method === "GET" ? response : null }, { status })
    );
    vi.stubGlobal("fetch", fetchLocation);
    const client = makeQueryClient();
    client.setQueryDefaults(locationQueryKeys.user(), { retry: false });
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(locationStore.getState()).toMatchObject({
      currentLocation: position, locationSource: "gps",
    }));
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(7);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(fetchLocation.mock.calls.filter(([, init]) => init.method === "GET")).toHaveLength(1);
    expect(fetchLocation.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(writes);
  });
});
