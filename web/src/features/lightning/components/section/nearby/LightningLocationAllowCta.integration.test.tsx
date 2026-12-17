import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { locationStore } from "@/features/location";

import { AlertModal } from "@/shared/components/ui/AlertModal";
import { alertStore } from "@/shared/store";

import { LightningLocationAllowCta } from "./LightningLocationAllowCta";

const bridge = vi.hoisted(() => ({
  supportsAppSettings: true,
  getLocationPermission: vi.fn(),
  requestLocationPermission: vi.fn(),
  getCurrentLocation: vi.fn(),
}));
const openSettings = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/native-app-info", () => ({
  getNativeLocationBridge: async () => bridge,
  openNativeAppSettings: openSettings,
}));
vi.mock("@/shared/lib/view/isWebViewUserAgent", () => ({ getRuntimeEnvironment: () => "webview" }));

describe("번개 탭에서 위치 권한 설정 후 복귀", () => {
  afterEach(() => {
    cleanup();
    alertStore.getState().close();
    locationStore.setState(locationStore.getInitialState());
    delete window.__pungdungActivation;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each([
    { scenario: "같은 화면이면 새 좌표를 한 번 저장한다", activation: 2, writes: 1 },
    { scenario: "위치 조회 중 화면을 닫으면 저장하지 않는다", activation: 0, writes: 0 },
    { scenario: "위치 조회 중 활성 화면이 교체되면 이전 좌표를 저장하지 않는다", activation: 3, writes: 0 },
  ])("$scenario", async ({ activation, writes }) => {
    const position = { latitude: 37, longitude: 127 };
    const fetchLocation = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === "GET") window.__pungdungActivation = activation;
      return Response.json({ code: "OK", message: "OK", isSuccess: true, response: null });
    });
    vi.stubGlobal("fetch", fetchLocation);
    window.__pungdungActivation = 1;
    bridge.getLocationPermission.mockResolvedValueOnce({ status: "denied", canAskAgain: false, servicesEnabled: true })
      .mockResolvedValue({ status: "granted", canAskAgain: true, servicesEnabled: true });
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    openSettings.mockResolvedValue("done");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LightningLocationAllowCta />
        <AlertModal />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "내 위치 공유" }));
    fireEvent.click(await screen.findByRole("button", { name: "설정으로 이동" }));
    await waitFor(() => expect(openSettings).toHaveBeenCalledOnce());

    window.__pungdungActivation = 2;
    await act(async () => {
      window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
    });

    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(2);
    expect(locationStore.getState().currentLocation).toEqual(position);
    expect(fetchLocation.mock.calls.filter(([, init]) => init.method === "GET")).toHaveLength(1);
    const posts = fetchLocation.mock.calls.filter(([, init]) => init.method === "POST");
    expect(posts).toHaveLength(writes);
    if (writes) expect(posts[0]).toEqual(["/api/location", expect.objectContaining({ body: JSON.stringify(position) })]);
  });
});
