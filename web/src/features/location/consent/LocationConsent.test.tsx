import { accountHash } from "@/core/api/account-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";
import { useLocationConsentOnEntry } from "./useLocationConsentOnEntry";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocationConsentHost } from "./LocationConsent";
import { LocationConsentSetting } from "./LocationConsentSetting";
import { hasLocationConsent, refreshConsent, saveLocationConsent, saveLocationPaused } from "./consent";
import { locationStore } from "../store/locationStore";
import { updateLocation } from "../services/updateLocation";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../api/client", () => ({ updateUserLocation: upload }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LocationConsentHost username="alice" />
      <LocationConsentSetting />
    </QueryClientProvider>
  );
});

afterEach(() => {
  cleanup();
  delete window.__pungdungActivation;
  vi.clearAllMocks();
  locationStore.setState(locationStore.getInitialState());
});

it("취소, 계정 전환, 철회 시 위치 사용을 막고 기존 좌표를 지운다", async () => {
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("취소"));
  expect(hasLocationConsent()).toBe(false);
  await expect(locationStore.getState().requestGpsPosition()).rejects.toThrow("동의");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("확인"));
  expect(hasLocationConsent()).toBe(true);
  act(() => refreshConsent("bob"));
  expect(hasLocationConsent()).toBe(false);
  act(() => refreshConsent("alice"));
  expect(hasLocationConsent()).toBe(true);
  locationStore.getState().setResolvedLocation({ latitude: 37, longitude: 127 }, "gps", null);
  fireEvent.click(screen.getByText("위치기반서비스 이용 동의 철회"));
  expect(locationStore.getState().currentLocation).toBeNull();
  expect(hasLocationConsent()).toBe(false);
});

it("이용 동의 후에도 제공 동의는 전송마다 받고 거절하면 GPS를 요청하지 않는다", async () => {
  const gps = vi.fn().mockResolvedValue({ latitude: 37, longitude: 127 });
  locationStore.setState({ requestGpsPosition: gps });
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("확인"));
  let result!: Promise<string | null>;
  await act(async () => { result = updateLocation(new AbortController().signal); });
  fireEvent.click(screen.getByText("취소"));
  expect(await result).toBeNull();
  expect(gps).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
  await act(async () => { result = updateLocation(new AbortController().signal); });
  fireEvent.click(screen.getByText("이번 위치 제공에 동의하고 계속하기"));
  expect(await result).toBe(accountHash("alice"));
  expect(upload).toHaveBeenCalledExactlyOnceWith({ latitude: 37, longitude: 127 }, expect.any(AbortSignal), accountHash("alice"));
});

it.each(["사용 중지", "동의 철회"])("GPS 응답 전에 %s 시 전송하지 않는다", async (action) => {
  const position = { latitude: 37, longitude: 127 };
  let finish!: (value: typeof position) => void;
  const gps = vi.fn(() => new Promise<typeof position>((resolve) => { finish = resolve; }));
  locationStore.setState({ requestGpsPosition: gps });
  let result!: Promise<string | null>;
  await act(async () => { result = updateLocation(new AbortController().signal); });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("확인"));
  const share = await screen.findByText("이번 위치 제공에 동의하고 계속하기");
  expect(gps).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(share); });
  expect(gps).toHaveBeenCalledOnce();
  fireEvent.click(action === "사용 중지" ? screen.getByRole("switch") : screen.getByText("위치기반서비스 이용 동의 철회"));
  finish(position);
  expect(await result).toBeNull();
  expect(upload).not.toHaveBeenCalled();
});

it("번개 진입 시 전문을 표시하고 체크 후 확인할 때만 GPS를 요청한다", async () => {
  const gps = vi.fn().mockResolvedValue({ latitude: 37, longitude: 127 });
  locationStore.setState({ requestGpsPosition: gps });
  const entry = renderHook(useLocationConsentOnEntry);
  expect(screen.getByRole("dialog")).toHaveAccessibleName("위치기반서비스 이용약관 동의");
  expect(screen.getByTitle("위치기반서비스 이용약관 전문")).toHaveAttribute("src", "/terms/location.html#sheet");
  const confirm = screen.getByRole("button", { name: "확인" });
  const checkbox = screen.getByRole("checkbox");
  expect(confirm).toBeDisabled();
  fireEvent.click(checkbox);
  expect(confirm).toBeEnabled();
  fireEvent.click(checkbox);
  expect(confirm).toBeDisabled();
  expect(hasLocationConsent()).toBe(false);
  expect(gps).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  await act(async () => { fireEvent.click(confirm); });
  expect(gps).toHaveBeenCalledOnce();
  entry.unmount();
  renderHook(useLocationConsentOnEntry);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("사전 로딩과 취소 후 복귀 시에는 열지 않고 화면을 벗어나면 닫는다", () => {
  window.__pungdungActivation = 0;
  const entry = renderHook(useLocationConsentOnEntry);
  expect(screen.queryByRole("dialog")).toBeNull();
  window.__pungdungActivation = 2;
  act(() => { window.dispatchEvent(new Event(APP_ACTIVE_EVENT)); });
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  act(() => { window.dispatchEvent(new Event(APP_ACTIVE_EVENT)); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(hasLocationConsent()).toBe(false);
  entry.unmount();
  const next = renderHook(useLocationConsentOnEntry);
  expect(screen.getByRole("dialog")).toBeVisible();
  next.unmount();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("약관을 체크한 뒤 시스템 취소로 닫으면 다시 열 때 확인이 비활성화된다", () => {
  const label = screen.getByText("위치정보 사용");
  fireEvent.click(label);
  fireEvent.click(screen.getByRole("checkbox", { name: "위치기반서비스 이용약관에 동의합니다." }));
  expect(screen.getByRole("button", { name: "확인" })).toBeEnabled();
  fireEvent(screen.getByRole("dialog"), new Event("cancel"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(hasLocationConsent()).toBe(false);
  fireEvent.click(label);
  expect(screen.getByRole("button", { name: "확인" })).toBeDisabled();
});

it("OFF 상태로 번개에 진입해도 위치를 복원하거나 약관을 자동으로 열지 않는다", async () => {
  saveLocationConsent("alice", true);
  act(() => refreshConsent("alice"));
  locationStore.getState().setResolvedLocation({ latitude: 37, longitude: 127 }, "gps", null);
  saveLocationPaused("alice", true);
  act(() => refreshConsent("alice"));
  renderHook(useLocationConsentOnEntry);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(hasLocationConsent()).toBe(true);
  expect(locationStore.getState().currentLocation).toBeNull();
  expect(await locationStore.getState().getCurrentPosition()).toBeNull();
});
