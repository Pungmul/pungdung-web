import { afterEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: vi.fn(),
  getAppInfo: vi.fn(),
}));

vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

import { getNativeAppInfo } from "./native-app-info";

describe("네이티브 앱 정보 조회", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "ReactNativeWebView");
    bridge.isWebViewBridgeAvailable = true;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("앱 외부에서는 지원하지 않는 상태를 반환한다", async () => {
    expect(await getNativeAppInfo()).toEqual({ status: "unavailable" });
  });

  it("브리지가 지원하면 앱 정보를 반환한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    const info = {
      appVersion: "1.0.0", buildNumber: "1", platform: "ios", bridgeVersion: 1,
      capabilities: { chatStorage: false, location: false, notifications: false },
    };
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValue(info);
    expect(await getNativeAppInfo()).toEqual({ status: "available", info });
  });

  it("이전 앱에 조회 기능이 없으면 지원하지 않는 상태를 반환한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(false);
    expect(await getNativeAppInfo()).toEqual({ status: "unavailable" });
  });

  it("브리지 초기화를 기다린 뒤 기능 지원 여부를 확인한다", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isWebViewBridgeAvailable = false;
    bridge.isNativeMethodAvailable.mockReturnValue(false);
    const result = getNativeAppInfo();
    setTimeout(() => { bridge.isWebViewBridgeAvailable = true; }, 100);
    await vi.advanceTimersByTimeAsync(150);
    expect(await result).toEqual({ status: "unavailable" });
  });

  it("브리지 호출이 실패하면 실패 상태를 반환한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockRejectedValue(new Error("bridge timeout"));
    expect(await getNativeAppInfo()).toEqual({ status: "failed" });
  });
});
