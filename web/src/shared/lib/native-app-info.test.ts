import { afterEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: vi.fn(),
  getAppInfo: vi.fn(),
  openUrl: vi.fn(),
  replaceUrl: vi.fn(),
  goBack: vi.fn(),
  syncAuthSnapshot: vi.fn(),
}));

vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

import { getNativeAppInfo, goBackInNative, openNativeUrl, replaceNativeUrl, syncNativeSession } from "./native-app-info";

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

  it("로그인 상태 동기화를 지원하는 앱에만 현재 화면의 결과를 보낸다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    const snapshot = { status: "authenticated", username: "tester", verifiedAt: 1 } as const;
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 1 });
    await syncNativeSession(1, snapshot);
    expect(bridge.syncAuthSnapshot).not.toHaveBeenCalled();
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 2 });
    await syncNativeSession(2, snapshot);
    expect(bridge.syncAuthSnapshot).toHaveBeenCalledWith(2, snapshot);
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

describe("네이티브 화면 이동", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "ReactNativeWebView");
    bridge.isWebViewBridgeAvailable = true;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("앱에서 URL을 열 때 네이티브 브리지를 호출한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.openUrl.mockResolvedValue(undefined);
    expect(await openNativeUrl("/board/d/123")).toBe("done");
    expect(bridge.openUrl).toHaveBeenCalledWith("/board/d/123");
  });

  it("앱 외부에서는 웹 이동을 사용하도록 지원하지 않는 상태를 반환한다", async () => {
    expect(await openNativeUrl("/board/d/123")).toBe("unavailable");
  });

  it("뒤로 가기 브리지를 지원하면 네이티브에 요청한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.goBack.mockResolvedValue(undefined);
    expect(await goBackInNative()).toBe("done");
    expect(bridge.goBack).toHaveBeenCalledOnce();
  });

  it("네이티브 스택이 비었으면 웹에 뒤로 가기를 맡긴다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.goBack.mockResolvedValueOnce(false);
    expect(await goBackInNative()).toBe("unavailable");
  });

  it("화면 교체를 지원하면 네이티브에 요청한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.replaceUrl.mockResolvedValue(undefined);
    expect(await replaceNativeUrl("/board/d/123")).toBe("done");
    expect(bridge.replaceUrl).toHaveBeenCalledWith("/board/d/123");
  });

  it("이전 앱이 화면 교체를 지원하지 않으면 웹 이동을 사용한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(false);
    expect(await replaceNativeUrl("/board/d/123")).toBe("unavailable");
  });
});
