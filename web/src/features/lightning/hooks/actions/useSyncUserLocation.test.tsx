import { QueryClientProvider } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/core/config/queryClient";

import { locationStore } from "@/features/location";
import { refreshConsent, saveLocationConsent, saveLocationPaused } from "@/features/location/consent/consent";
import { LocationConsentHost } from "@/features/location/consent/LocationConsent";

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
    saveLocationConsent("member", true);
    refreshConsent("member");
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
    window.__pungdungActivation = 7;
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    locationStore.setState(locationStore.getInitialState());
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    refreshConsent();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.__pungdungActivation;
  });

  it("다른 탭에서 위치 사용을 중지한 뒤 동의를 철회해도 GPS 재조회 없이 서울역 기준을 복원한다", async () => {
    const client = makeQueryClient();
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <LocationConsentHost username="member" />
          {children}
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("gps"));

    saveLocationPaused("member", true);
    act(() => { window.dispatchEvent(new StorageEvent("storage")); });
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("seoul_station"));

    saveLocationConsent("member", false);
    act(() => { window.dispatchEvent(new StorageEvent("storage")); });
    await waitFor(() => expect(locationStore.getState().locationSource).toBe("seoul_station"));
    expect(bridge.getCurrentLocation).toHaveBeenCalledOnce();
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
  });

  it.each([
    { host: "웹", state: "prompt", reads: 0 },
    { host: "PWA", state: "prompt", reads: 0 },
    { host: "웹", state: "denied", reads: 0 },
    { host: "웹", state: "granted", reads: 1 },
  ])("$host 권한이 $state 이면 GPS를 $reads회 조회하고 저장하지 않는다", async ({ host, state, reads }) => {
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
    renderHook(useSyncUserLocation, {
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    });

    await waitFor(() => expect(query).toHaveBeenCalledWith({ name: "geolocation" }));
    if (reads) await waitFor(() => expect(locationStore.getState().currentLocation).toEqual(position));
    expect(getCurrentPosition).toHaveBeenCalledTimes(reads);
    expect(fetchLocation).not.toHaveBeenCalled();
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
    expect(fetchLocation).not.toHaveBeenCalled();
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

});
