import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { locationStore } from "@/features/location";

import { useSyncUserLocation } from "./useSyncUserLocation";

const bridge = vi.hoisted(() => ({ getCurrentLocation: vi.fn(), requestLocationPermission: vi.fn() }));
vi.mock("@/shared/lib/native-app-info", () => ({ getNativeLocationBridge: async () => bridge }));
vi.mock("@/shared/lib/view/isWebViewUserAgent", () => ({ getRuntimeEnvironment: () => "webview" }));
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
    window.__pungdungActivation = 7;
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    locationStore.setState(locationStore.getInitialState());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    delete window.__pungdungActivation;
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
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
