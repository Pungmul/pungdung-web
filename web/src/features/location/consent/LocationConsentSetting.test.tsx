import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { APP_ACTIVE_EVENT, APP_USER_AGENT } from "@pungdung/bridge-contract";

import { AlertModal } from "@/shared/components/ui/AlertModal";
import { alertStore } from "@/shared/store";

import { canUseLocation, hasLocationConsent, saveLocationConsent } from "./consent";
import { LocationConsentHost } from "./LocationConsent";
import { LocationConsentSetting } from "./LocationConsentSetting";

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

const permission = Object.assign(new EventTarget(), { state: "denied" });
const gps = vi.fn();

function showSetting() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LocationConsentHost username="member" />
      <LocationConsentSetting />
      <AlertModal />
    </QueryClientProvider>
  );
  return screen.getByRole("switch", { name: "위치정보 사용" });
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  permission.state = "denied";
  vi.stubGlobal("navigator", {
    userAgent: "iPhone",
    standalone: true,
    permissions: { query: async () => permission },
    geolocation: { getCurrentPosition: gps },
  });
});

afterEach(() => {
  cleanup();
  alertStore.getState().close();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete window.__pungdungActivation;
});

it("미동의 상태에서 켤 때만 약관을 표시하고 허용된 기기는 좌표 조회 없이 켜고 끈다", async () => {
  permission.state = "granted";
  const toggle = showSetting();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("취소"));
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("확인"));
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  expect(hasLocationConsent()).toBe(true);
  expect(canUseLocation()).toBe(false);
  expect(toggle).not.toBeChecked();
  cleanup();
  const restored = showSetting();
  await waitFor(() => expect(restored).toBeEnabled());
  expect(restored).not.toBeChecked();
  fireEvent.click(restored);
  await waitFor(() => expect(restored).toBeChecked());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(canUseLocation()).toBe(true);
  expect(gps).not.toHaveBeenCalled();
});

it("기기 거절 시 동의를 유지하고 iOS PWA 안내를 재사용하며 권한 복구를 반영한다", async () => {
  saveLocationConsent("member", true);
  const toggle = showSetting();
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(toggle);
  expect(await screen.findByRole("dialog")).toHaveTextContent("개인정보 보호 및 보안 → 위치 서비스");
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(screen.getByText("확인"));
  expect(hasLocationConsent()).toBe(true);
  permission.state = "granted";
  act(() => { permission.dispatchEvent(new Event("change")); });
  expect(toggle).toBeChecked();
  expect(gps).not.toHaveBeenCalled();
});

it("기기 권한이 거절된 상태에서도 남은 동의를 직접 철회할 수 있다", async () => {
  saveLocationConsent("member", true);
  showSetting();
  fireEvent.click(await screen.findByText("위치기반서비스 이용 동의 철회"));
  expect(hasLocationConsent()).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("앱에서 설정으로 이동한 뒤 복귀하면 좌표 조회 없이 허용을 반영한다", async () => {
  vi.stubGlobal("navigator", { userAgent: APP_USER_AGENT });
  window.__pungdungActivation = 1;
  saveLocationConsent("member", true);
  const denied = { status: "denied", canAskAgain: false, servicesEnabled: true };
  bridge.getLocationPermission.mockResolvedValue(denied);
  openSettings.mockResolvedValue("done");
  const toggle = showSetting();
  await waitFor(() => expect(toggle).toBeEnabled());
  fireEvent.click(toggle);
  fireEvent.click(await screen.findByText("설정으로 이동"));
  await waitFor(() => expect(openSettings).toHaveBeenCalledOnce());
  bridge.getLocationPermission.mockResolvedValue({ ...denied, status: "granted" });
  act(() => { window.dispatchEvent(new Event(APP_ACTIVE_EVENT)); });
  await waitFor(() => expect(toggle).toBeChecked());
  expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
  expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
});

it("약관과 기기 권한이 모두 없으면 약관 확인 후에만 권한 재설정을 안내한다", async () => {
  const toggle = showSetting();
  fireEvent.click(toggle);
  expect(screen.getByRole("dialog")).toHaveAccessibleName("위치기반서비스 이용약관 동의");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "확인" }));
  expect(await screen.findByText("위치 접근 권한이 필요해요")).toBeVisible();
  expect(hasLocationConsent()).toBe(true);
  expect(toggle).not.toBeChecked();
  expect(gps).not.toHaveBeenCalled();
});

it("재요청 가능한 앱은 약관에 다시 동의하지 않고 기기 권한만 요청한다", async () => {
  vi.stubGlobal("navigator", { userAgent: APP_USER_AGENT });
  window.__pungdungActivation = 2;
  saveLocationConsent("member", true);
  const permissionState = { status: "denied", canAskAgain: true, servicesEnabled: true };
  bridge.getLocationPermission.mockResolvedValueOnce(permissionState)
    .mockResolvedValue({ ...permissionState, status: "granted" });
  const toggle = showSetting();
  await waitFor(() => expect(toggle).toBeEnabled());
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toBeChecked());
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bridge.requestLocationPermission).toHaveBeenCalledExactlyOnceWith(2);
  expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
});
