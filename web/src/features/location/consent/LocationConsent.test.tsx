import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocationConsentHost, LocationConsentSetting } from "./LocationConsent";
import { hasLocationConsent, refreshConsent } from "./consent";
import { locationStore } from "../store/locationStore";
import { updateLocation } from "../services/updateLocation";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../api/client", () => ({ updateUserLocation: upload }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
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
  vi.clearAllMocks();
  locationStore.setState(locationStore.getInitialState());
});

it("취소, 계정 전환, 철회 시 위치 사용을 막고 기존 좌표를 지운다", async () => {
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("나중에"));
  expect(hasLocationConsent()).toBe(false);
  await expect(locationStore.getState().requestGpsPosition()).rejects.toThrow("동의");
  fireEvent.click(toggle);
  fireEvent.click(screen.getByText("동의하고 계속하기"));
  expect(hasLocationConsent()).toBe(true);
  act(() => refreshConsent("bob"));
  expect(hasLocationConsent()).toBe(false);
  act(() => refreshConsent("alice"));
  expect(hasLocationConsent()).toBe(true);
  locationStore.getState().setResolvedLocation({ latitude: 37, longitude: 127 }, "gps", null);
  fireEvent.click(toggle);
  expect(locationStore.getState().currentLocation).toBeNull();
  expect(hasLocationConsent()).toBe(false);
});

it("이용 동의 후에도 제공 동의는 전송마다 받고 거절하면 GPS를 요청하지 않는다", async () => {
  const gps = vi.fn().mockResolvedValue({ latitude: 37, longitude: 127 });
  locationStore.setState({ requestGpsPosition: gps });
  fireEvent.click(screen.getByRole("switch"));
  fireEvent.click(screen.getByText("동의하고 계속하기"));
  let result!: Promise<boolean>;
  await act(async () => { result = updateLocation(); });
  fireEvent.click(screen.getByText("나중에"));
  expect(await result).toBe(false);
  expect(gps).not.toHaveBeenCalled();
  expect(upload).not.toHaveBeenCalled();
  await act(async () => { result = updateLocation(); });
  fireEvent.click(screen.getByText("이번 위치 제공에 동의하고 계속하기"));
  expect(await result).toBe(true);
  expect(upload).toHaveBeenCalledExactlyOnceWith({ latitude: 37, longitude: 127 });
});

it("첫 요청에서 이용과 제공을 차례로 확인하고 GPS 응답 전에 철회하면 전송하지 않는다", async () => {
  const position = { latitude: 37, longitude: 127 };
  let finish!: (value: typeof position) => void;
  const gps = vi.fn(() => new Promise<typeof position>((resolve) => { finish = resolve; }));
  locationStore.setState({ requestGpsPosition: gps });
  let result!: Promise<boolean>;
  await act(async () => { result = updateLocation(); });
  fireEvent.click(screen.getByText("동의하고 계속하기"));
  const share = await screen.findByText("이번 위치 제공에 동의하고 계속하기");
  expect(gps).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(share); });
  expect(gps).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("switch"));
  finish(position);
  expect(await result).toBe(false);
  expect(upload).not.toHaveBeenCalled();
});
