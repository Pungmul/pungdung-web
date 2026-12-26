import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useLightningLocationUpdate } from "./useLightningLocationUpdate";

import { refreshConsent, saveLocationConsent, useLocationConsent } from "@/features/location/consent/consent";
import { locationStore } from "@/features/location/store/locationStore";

const upload = vi.hoisted(() => vi.fn());
let pathname = "/lightning";

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/features/location", () => import("@/features/location/services/updateLocation"));
vi.mock("@/features/location/api/client", () => ({ updateUserLocation: upload }));

const position = { latitude: 37, longitude: 127 };
const gps = vi.fn(async () => position);

beforeEach(() => {
  pathname = "/lightning";
  localStorage.clear();
  refreshConsent("alice");
  locationStore.setState({ requestGpsPosition: gps });
});

afterEach(() => {
  refreshConsent();
  locationStore.setState(locationStore.getInitialState());
  vi.resetAllMocks();
});

async function beginSharing() {
  saveLocationConsent("alice", true);
  refreshConsent("alice");
  const view = renderHook(useLightningLocationUpdate);
  const pending = view.result.current();
  await act(async () => {});
  const prompt = useLocationConsent.getState().prompt;
  expect(prompt?.sharing).toBe(true);
  return { view, pending, accept: () => {
    useLocationConsent.setState({ prompt: null });
    prompt?.resolve(true);
  } };
}

it("화면이 사라지면 이용 동의창을 닫고 제공 동의로 넘어가지 않는다", async () => {
  const view = renderHook(useLightningLocationUpdate);
  const pending = view.result.current();
  expect(useLocationConsent.getState().prompt?.sharing).toBe(false);
  view.unmount();
  expect(await pending).toBe(false);
  expect(useLocationConsent.getState().prompt).toBeNull();
  expect(gps).not.toHaveBeenCalled();
});

it("화면이 유지돼도 경로가 바뀌면 제공 동의를 취소한다", async () => {
  const { view, pending } = await beginSharing();
  pathname = "/home";
  view.rerender();
  expect(useLocationConsent.getState().prompt).toBeNull();
  expect(await pending).toBe(false);
  expect(gps).not.toHaveBeenCalled();
  view.unmount();
});

it("GPS 응답이 늦어 화면을 떠난 경우 좌표를 전송하지 않는다", async () => {
  let finish!: (value: typeof position) => void;
  gps.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const { view, pending, accept } = await beginSharing();
  await act(async () => { accept(); });
  expect(gps).toHaveBeenCalledOnce();
  view.unmount();
  finish(position);
  expect(await pending).toBe(false);
  expect(upload).not.toHaveBeenCalled();
});

it("페이지를 나갔다 돌아와도 이전 전송의 성공 응답으로 생성이나 참여를 계속하지 않는다", async () => {
  let finish!: () => void;
  upload.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  const { view, pending, accept } = await beginSharing();
  await act(async () => { accept(); });
  const signal = upload.mock.calls[0]?.[1];
  expect(signal.aborted).toBe(false);
  window.dispatchEvent(new Event("pagehide"));
  window.dispatchEvent(new Event("pageshow"));
  expect(signal.aborted).toBe(true);
  finish();
  expect(await pending).toBe(false);
  const next = view.result.current();
  await act(async () => {});
  expect(useLocationConsent.getState().prompt?.sharing).toBe(true);
  view.unmount();
  expect(await next).toBe(false);
});
