import { LocationConsentHost } from "@/features/location/consent/LocationConsent";
import { refreshConsent, saveLocationConsent } from "@/features/location/consent/consent";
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
    { scenario: "같은 화면이면 서버 전송 없이 새 좌표를 표시한다", activation: 2, visible: true },
    { scenario: "위치 조회 중 화면을 닫으면 표시하지 않는다", activation: 0, visible: false },
    { scenario: "위치 조회 중 활성 화면이 교체되면 이전 좌표를 표시하지 않는다", activation: 3, visible: false },
  ])("$scenario", async ({ activation, visible }) => {
    const position = { latitude: 37, longitude: 127 };
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    saveLocationConsent("member", true);
    refreshConsent("member");
    const fetchLocation = vi.fn();
    vi.stubGlobal("fetch", fetchLocation);
    window.__pungdungActivation = 1;
    bridge.getLocationPermission.mockResolvedValueOnce({ status: "denied", canAskAgain: false, servicesEnabled: true })
      .mockResolvedValue({ status: "granted", canAskAgain: true, servicesEnabled: true });
    bridge.getCurrentLocation.mockImplementation(async () => {
      window.__pungdungActivation = activation;
      return { ok: true, position };
    });
    openSettings.mockResolvedValue("done");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LocationConsentHost username="member" />
        <LightningLocationAllowCta />
        <AlertModal />
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByRole("button", { name: "내 위치 사용" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    fireEvent.click(await screen.findByRole("button", { name: "설정으로 이동" }));
    await waitFor(() => expect(openSettings).toHaveBeenCalledOnce());

    window.__pungdungActivation = 2;
    await act(async () => {
      window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
    });

    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(2);
    expect(locationStore.getState().currentLocation).toEqual(visible ? position : null);
    expect(fetchLocation).not.toHaveBeenCalled();
  });
});
