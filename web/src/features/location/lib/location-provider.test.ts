import { refreshConsent, saveLocationConsent } from "@/features/location/consent/consent";
import { APP_ACTIVE_EVENT, LOCATION_EVENT } from "@pungdung/bridge-contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readPosition, watchLocation } from "./location-provider";

const bridge = vi.hoisted(() => ({
  getCurrentLocation: vi.fn(),
  requestLocationPermission: vi.fn(),
  startLocationWatch: vi.fn(),
  stopLocationWatch: vi.fn(),
}));
const getBridge = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/native-app-info", () => ({ getNativeLocationBridge: getBridge }));

const position = { latitude: 37, longitude: 127 };
const browser = vi.fn();

describe("위치 제공자 선택", () => {
  beforeEach(() => {
    saveLocationConsent("member", true);
    refreshConsent("member");
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { userAgent: "PungdungApp", geolocation: { getCurrentPosition: browser } });
    window.__pungdungActivation = 1;
    getBridge.mockResolvedValue(bridge);
    bridge.getCurrentLocation.mockResolvedValue({ ok: true, position });
    bridge.startLocationWatch.mockResolvedValue(true);
    bridge.stopLocationWatch.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.__pungdungActivation;
  });

  it("초기 위치 복원 중 권한 요청 없이 앱에서 좌표만 조회한다", async () => {
    expect(await readPosition(false)).toEqual(position);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(browser).not.toHaveBeenCalled();
  });

  it.each([undefined, 0])("웹이 먼저 열리면 초기 화면 번호 %s에서 활성화를 기다렸다가 한 번만 조회한다", async (activation) => {
    if (activation === undefined) delete window.__pungdungActivation;
    else window.__pungdungActivation = activation;
    const pending = readPosition(false);
    await Promise.resolve();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
    window.__pungdungActivation = 2;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    expect(await pending).toEqual(position);
    expect(bridge.getCurrentLocation).toHaveBeenCalledExactlyOnceWith(2);
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
  });

  it("활성화가 끝내 오지 않으면 대기를 종료하고 뒤늦게 조회하지 않는다", async () => {
    vi.useFakeTimers();
    try {
      delete window.__pungdungActivation;
      const failure = expect(readPosition(false)).rejects.toMatchObject({ reason: "unavailable" });
      await vi.advanceTimersByTimeAsync(2000);
      await failure;
      window.__pungdungActivation = 2;
      window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
      expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("권한 응답을 기다리다 화면이 바뀌면 새 화면 번호로 좌표를 요청하지 않는다", async () => {
    bridge.requestLocationPermission.mockImplementationOnce(async () => {
      window.__pungdungActivation = 2;
      return { servicesEnabled: true, status: "granted" };
    });
    await expect(readPosition(true)).rejects.toMatchObject({ reason: "unavailable" });
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("브리지 연결을 기다리다 화면이 바뀌면 이전 화면의 위치 요청을 버린다", async () => {
    bridge.requestLocationPermission.mockResolvedValue({ servicesEnabled: true, status: "granted" });
    const pending = readPosition(true);
    window.__pungdungActivation = 2;
    await expect(pending).rejects.toMatchObject({ reason: "unavailable" });
    expect(bridge.requestLocationPermission).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("앱에서 거절하면 웹 권한을 다시 묻지 않는다", async () => {
    bridge.requestLocationPermission.mockResolvedValue({ servicesEnabled: true, status: "denied" });
    await expect(readPosition(true)).rejects.toMatchObject({ code: 1, reason: "denied" });
    expect(browser).not.toHaveBeenCalled();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("브리지 응답을 잃어도 웹 위치 요청으로 전환하지 않는다", async () => {
    getBridge.mockRejectedValue(new Error("응답 유실"));
    await expect(readPosition(true)).rejects.toThrow("응답 유실");
    expect(browser).not.toHaveBeenCalled();
  });

  it.each(["브라우저", "PWA", "구형 앱"])("%s에서는 기존 웹 위치 API를 유지한다", async (kind) => {
    if (kind === "구형 앱") getBridge.mockResolvedValue(null);
    else {
      vi.stubGlobal("navigator", { userAgent: "Safari", standalone: kind === "PWA", geolocation: { getCurrentPosition: browser } });
    }
    browser.mockImplementation((resolve) => resolve({ coords: position }));
    expect(await readPosition(true)).toEqual(position);
    expect(browser).toHaveBeenCalledOnce();
    expect(bridge.getCurrentLocation).not.toHaveBeenCalled();
  });

  it("화면 비활성화 뒤에는 전송 대기 중인 좌표와 뒤늦게 도착한 좌표를 전달하지 않는다", async () => {
    vi.useFakeTimers();
    const receive = vi.fn();
    const stop = watchLocation(receive, vi.fn(), vi.fn());
    try {
      await vi.advanceTimersByTimeAsync(0);
      const [activation, watchId] = bridge.startLocationWatch.mock.calls[0] ?? [];
      const emit = () => window.dispatchEvent(new CustomEvent(LOCATION_EVENT, {
        detail: { activation, watchId, result: { ok: true, position } },
      }));
      emit();
      emit();
      window.__pungdungActivation = 0;
      await vi.advanceTimersByTimeAsync(10000);
      emit();
      await vi.advanceTimersByTimeAsync(10000);
      expect(receive).toHaveBeenCalledOnce();
    } finally {
      stop();
      vi.useRealTimers();
    }
  });

  it("화면 복귀 시 재구독하고 이전 번호와 해제 후의 좌표를 무시한다", async () => {
    const receive = vi.fn();
    const stop = watchLocation(receive, vi.fn(), vi.fn());
    await vi.waitFor(() => expect(bridge.startLocationWatch).toHaveBeenCalledOnce());
    window.__pungdungActivation = 2;
    window.dispatchEvent(new Event(APP_ACTIVE_EVENT));
    await vi.waitFor(() => expect(bridge.startLocationWatch).toHaveBeenCalledTimes(2));
    const emit = (call: number) => {
      const [activation, watchId] = bridge.startLocationWatch.mock.calls[call] ?? [];
      window.dispatchEvent(new CustomEvent(LOCATION_EVENT, { detail: { activation, watchId, result: { ok: true, position } } }));
    };
    emit(0);
    expect(receive).not.toHaveBeenCalled();
    emit(1);
    stop();
    emit(1);
    expect(receive).toHaveBeenCalledOnce();
    expect(bridge.stopLocationWatch).toHaveBeenCalledTimes(2);
  });
});
