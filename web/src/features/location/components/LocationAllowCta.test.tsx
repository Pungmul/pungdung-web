import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LocationConsentHost } from "../consent/LocationConsent";
import { canUseLocation, hasLocationConsent, refreshConsent, saveLocationConsent, saveLocationPaused } from "@/features/location/consent/consent";
import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AlertModal } from "@/shared/components/ui/AlertModal";
import { alertStore } from "@/shared/store";

import { LocationAllowCta } from "./LocationAllowCta";
import { locationStore } from "../store/locationStore";

const bridge = vi.hoisted(() => ({
  supportsAppSettings: true,
  getLocationPermission: vi.fn(),
  requestLocationPermission: vi.fn(),
  getCurrentLocation: vi.fn(),
}));
const settings = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/native-app-info", () => ({
  getNativeLocationBridge: async () => bridge,
  openNativeAppSettings: settings,
}));
vi.mock("@/shared/lib/view/isWebViewUserAgent", () => ({ getRuntimeEnvironment: () => "webview" }));

const denied = { status: "denied", canAskAgain: false, servicesEnabled: true };
const allowed = { ...denied, status: "granted" };
const position = { latitude: 37.5665, longitude: 126.978 };

function renderCta(onAllowed = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LocationConsentHost username="member" />
      <LocationAllowCta onAllowed={onAllowed} />
      <AlertModal />
    </QueryClientProvider>
  );
}

async function confirmLocationUse() {
  fireEvent.click(await screen.findByRole("button", { name: "내 위치 사용" }));
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "확인" })); });
}

async function confirmSettings() {
  await confirmLocationUse();
  expect(settings).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "설정으로 이동" }));
  await waitFor(() => expect(settings).toHaveBeenCalledOnce());
}

async function resume() {
  await act(async () => {
    window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
  });
}

describe("앱 위치 권한 설정 복귀", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    saveLocationConsent("member", true);
    refreshConsent("member");
    vi.clearAllMocks();
    window.__pungdungActivation = 1;
    bridge.supportsAppSettings = true;
    bridge.getLocationPermission.mockResolvedValue(denied);
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    settings.mockResolvedValue("done");
    locationStore.getState().setLocationView({ locationSource: null, currentLocation: null, locationLabel: null });
  });

  afterEach(() => {
    cleanup();
    alertStore.getState().close();
    delete window.__pungdungActivation;
  });

  it("중지 상태에서 앱 위치 권한이 있으면 약관을 다시 묻지 않고 위치를 갱신한다", async () => {
    saveLocationPaused("member", true);
    bridge.getLocationPermission.mockResolvedValue(allowed);
    bridge.requestLocationPermission.mockResolvedValue(allowed);
    const onAllowed = vi.fn();
    renderCta(onAllowed);
    fireEvent.click(await screen.findByRole("button", { name: "내 위치 사용" }));
    await waitFor(() => expect(onAllowed).toHaveBeenCalledOnce());
    expect(canUseLocation()).toBe(true);
    expect(bridge.getCurrentLocation).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("중지하지 않은 상태에서는 내 위치 사용을 누를 때마다 약관을 보여주고 취소하면 위치를 요청하지 않는다", async () => {
    renderCta();
    for (let i = 0; i < 2; i++) {
      fireEvent.click(await screen.findByRole("button", { name: "내 위치 사용" }));
      expect(screen.getByRole("dialog")).toHaveAccessibleName("위치기반서비스 이용약관 동의");
      expect(screen.getByRole("button", { name: "확인" })).toBeDisabled();
      fireEvent.click(screen.getByRole("checkbox"));
      await act(async () => { fireEvent.click(screen.getByText("취소")); });
      expect(screen.queryByRole("dialog")).toBeNull();
    }
    expect(hasLocationConsent()).toBe(true);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
    expect(settings).not.toHaveBeenCalled();
  });

  it("최초 허용 직후 GPS가 시간 초과되면 권한을 다시 묻지 않고 재시도한다", async () => {
    bridge.getLocationPermission.mockResolvedValueOnce({ ...denied, canAskAgain: true }).mockResolvedValue(allowed);
    bridge.requestLocationPermission.mockResolvedValue(allowed);
    bridge.getCurrentLocation.mockResolvedValueOnce({ ok: false, reason: "timeout" });
    const onAllowed = vi.fn();
    renderCta(onAllowed);
    await confirmLocationUse();
    expect(await screen.findByRole("alert")).toHaveTextContent("요청 시간");
    await confirmLocationUse();
    await waitFor(() => expect(onAllowed).toHaveBeenCalledOnce());
    expect(bridge.requestLocationPermission).toHaveBeenCalledOnce();
    expect(bridge.getCurrentLocation).toHaveBeenCalledTimes(2);
  });

  it("최초 거절 후 설정을 열고 허용해서 돌아오면 좌표와 화면을 한 번 갱신한다", async () => {
    bridge.getLocationPermission.mockResolvedValueOnce({ ...denied, status: "undetermined", canAskAgain: true });
    bridge.requestLocationPermission.mockResolvedValue(denied);
    const onAllowed = vi.fn();
    renderCta(onAllowed);
    await confirmLocationUse();
    await waitFor(() => expect(bridge.getLocationPermission).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await confirmSettings();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
    bridge.getLocationPermission.mockResolvedValue(allowed);
    window.__pungdungActivation = 2;
    await resume();
    await resume();
    expect(bridge.requestLocationPermission).toHaveBeenCalledOnce();
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(2);
    expect(locationStore.getState().currentLocation).toEqual(position);
    expect(onAllowed).toHaveBeenCalledOnce();
    expect(screen.queryByText("설정으로 이동")).toBeNull();
  });

  it("변경 없이 돌아오면 재요청이나 위치 조회 없이 공유 버튼을 유지한다", async () => {
    renderCta();
    await confirmSettings();
    await resume();
    expect(screen.getByText("내 위치 사용")).toBeEnabled();
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("재요청 불가일 때 공유 버튼을 눌러야 확인창이 열리고 취소하면 설정으로 이동하지 않는다", async () => {
    renderCta();
    expect(await screen.findByText("내 위치 사용")).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
    await confirmLocationUse();
    expect(screen.getByRole("dialog")).toHaveTextContent("위치 권한이 필요해요");
    fireEvent.click(screen.getByText("취소"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("내 위치 사용")).toBeEnabled();
    expect(settings).not.toHaveBeenCalled();
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    bridge.getLocationPermission.mockResolvedValue(allowed);
    await resume();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("거절 후 재요청할 수 있으면 설정 확인창 없이 OS에 권한을 요청한다", async () => {
    bridge.getLocationPermission.mockResolvedValue({ ...denied, canAskAgain: true });
    bridge.requestLocationPermission.mockResolvedValue(allowed);
    const onAllowed = vi.fn();
    renderCta(onAllowed);
    await confirmLocationUse();
    await waitFor(() => expect(onAllowed).toHaveBeenCalledOnce());
    expect(bridge.requestLocationPermission).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(settings).not.toHaveBeenCalled();
  });

  it("복귀 직후 GPS 조회가 실패하면 권한을 다시 묻지 않고 재시도한다", async () => {
    const onAllowed = vi.fn();
    renderCta(onAllowed);
    await confirmSettings();
    bridge.getLocationPermission.mockResolvedValue(allowed);
    bridge.getCurrentLocation.mockResolvedValueOnce({ ok: false, reason: "timeout" });
    await resume();
    expect(await screen.findByRole("alert")).toHaveTextContent("요청 시간");
    await confirmLocationUse();
    await waitFor(() => expect(onAllowed).toHaveBeenCalledOnce());
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).toHaveBeenCalledTimes(2);
  });

  it("위치 서비스가 꺼진 경우 앱별 설정 대신 기기 설정을 안내한다", async () => {
    bridge.getLocationPermission.mockResolvedValue({ ...denied, servicesEnabled: false });
    renderCta();
    await confirmLocationUse();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("alert")).toHaveTextContent("위치 서비스");
    expect(screen.queryByText("설정으로 이동")).toBeNull();
  });

  it("지원하지 않는 앱에서는 수동 설정 안내를 제공한다", async () => {
    bridge.supportsAppSettings = false;
    renderCta();
    await confirmLocationUse();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("alert")).toHaveTextContent("기기 설정");
    expect(settings).not.toHaveBeenCalled();
  });

  it("설정 열기 실패 후 화면을 다시 활성화해도 공유를 실행하지 않는다", async () => {
    settings.mockResolvedValue("failed");
    renderCta();
    await confirmSettings();
    expect(await screen.findByText(/앱 설정을 열 수 없습니다/)).toBeVisible();
    bridge.getLocationPermission.mockResolvedValue(allowed);
    await resume();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });
});
