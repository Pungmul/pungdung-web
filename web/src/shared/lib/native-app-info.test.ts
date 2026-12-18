import { afterEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: vi.fn(),
  getAppInfo: vi.fn(),
  setThemePreference: vi.fn(),
  openAppSettings: vi.fn(),
  saveImage: vi.fn(),
  share: vi.fn(),
  openMap: vi.fn(),
  openUrl: vi.fn(),
  replaceUrl: vi.fn(),
  goBack: vi.fn(),
  syncAuthSnapshot: vi.fn(),
  syncAppSnapshot: vi.fn(),
}));

vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

import { getNativeAppInfo, getNativeLocationBridge, goBackInNative, openNativeAppSettings, openNativeUrl, replaceNativeUrl, runDeviceAction, saveNativeImage, setNativeThemePreference, syncNativeSession } from "./native-app-info";

describe("네이티브 앱 정보 조회", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "ReactNativeWebView");
    Reflect.deleteProperty(window, "__pungdungActivation");
    bridge.isWebViewBridgeAvailable = true;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("공유 기능이 없는 이전 앱과 실패한 요청을 구분하고 공유를 반복하지 않는다", async () => {
    window.ReactNativeWebView = { postMessage: vi.fn() };
    window.__pungdungActivation = 22;
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 7, capabilities: {} })
      .mockResolvedValue({ bridgeVersion: 8, capabilities: { shareLink: true, openMap: true } });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    const content = { kind: "link", url: "/post/d/9" } as const;
    expect(await runDeviceAction(content)).toBe("unavailable");
    bridge.share.mockRejectedValueOnce(new Error());
    expect(await runDeviceAction(content)).toBe("failed");
    expect(bridge.share).toHaveBeenCalledExactlyOnceWith(22, content);
    const destination = { provider: "naver", latitude: 37, longitude: 127, title: "공연" } as const;
    expect(await runDeviceAction({ kind: "map", destination })).toBe("done");
    expect(bridge.openMap).toHaveBeenCalledWith(22, destination);
  });

  it("사진 저장은 브리지 버전, 지원 표시와 메서드를 모두 확인한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    window.__pungdungActivation = 3;
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 5, capabilities: { saveImage: true } })
      .mockResolvedValueOnce({ bridgeVersion: 6, capabilities: {} })
      .mockResolvedValue({ bridgeVersion: 6, capabilities: { saveImage: true } });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    expect(await saveNativeImage("/photo.jpg")).toBe("unavailable");
    expect(await saveNativeImage("/photo.jpg")).toBe("unavailable");
    bridge.isNativeMethodAvailable.mockImplementation(name => name !== "saveImage");
    expect(await saveNativeImage("/photo.jpg")).toBe("failed");
    expect(bridge.saveImage).not.toHaveBeenCalled();
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.saveImage.mockResolvedValueOnce("saved");
    expect(await saveNativeImage("/photo.jpg")).toBe("saved");
    expect(bridge.saveImage).toHaveBeenCalledWith(3, "/photo.jpg");
  });

  it("테마 기능이 없는 이전 앱과 메서드가 누락된 앱을 구분한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValueOnce({ capabilities: {} });
    expect(await setNativeThemePreference("light", "change")).toBe("unavailable");
    bridge.getAppInfo.mockResolvedValueOnce({ capabilities: { theme: true } });
    bridge.isNativeMethodAvailable.mockImplementation((name) => name === "getAppInfo");
    expect(await setNativeThemePreference("light", "change")).toBe("failed");
    expect(bridge.setThemePreference).not.toHaveBeenCalled();
  });

  it("테마 선택과 초기 이전을 구분해 앱에 전달한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.getAppInfo.mockResolvedValue({ capabilities: { theme: true } });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.setThemePreference.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await setNativeThemePreference("dark", "initialize")).toBe("done");
    expect(bridge.setThemePreference).toHaveBeenCalledWith("dark", "initialize");
    expect(await setNativeThemePreference("light", "change")).toBe("failed");
  });

  it("앱 설정은 위치 기능과 독립적으로 인자 없이 호출한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.getAppInfo.mockResolvedValue({ capabilities: { appSettings: true, location: false } });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    expect(await openNativeAppSettings()).toBe("done");
    expect(bridge.openAppSettings).toHaveBeenCalledWith();
    bridge.openAppSettings.mockRejectedValueOnce(new Error("열기 실패"));
    expect(await openNativeAppSettings()).toBe("failed");
  });

  it("지원 표시나 설정 메서드가 없으면 호출하지 않는다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.getAppInfo.mockResolvedValueOnce({ capabilities: {} });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    expect(await openNativeAppSettings()).toBe("unavailable");
    bridge.getAppInfo.mockResolvedValueOnce({ capabilities: { appSettings: true } });
    bridge.isNativeMethodAvailable.mockImplementation((name) => name !== "openAppSettings");
    expect(await openNativeAppSettings()).toBe("unavailable");
    expect(bridge.openAppSettings).not.toHaveBeenCalled();
  });

  it("위치 메서드를 반환할 때 브리지 프록시의 then을 호출하지 않는다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValue({ capabilities: { location: true } });
    const then = vi.fn((resolve: (value: null) => void) => resolve(null));
    Object.defineProperty(bridge, "then", { configurable: true, value: then });
    try {
      expect(await getNativeLocationBridge()).not.toBeNull();
      expect(then).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(bridge, "then");
    }
  });

  it("위치 기능을 지원하지 않는 구버전은 웹 위치 API를 사용한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValue({ capabilities: { location: false } });
    expect(await getNativeLocationBridge()).toBeNull();
  });

  it("앱이 위치 지원을 표시해도 구독 해제 메서드가 없으면 호출을 차단한다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.getAppInfo.mockResolvedValue({ capabilities: { location: true } });
    bridge.isNativeMethodAvailable.mockImplementation((name) => name !== "stopLocationWatch");
    await expect(getNativeLocationBridge()).rejects.toThrow("계약");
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
    const snapshot = {
      auth: { status: "authenticated", username: "tester", verifiedAt: 1 },
      profile: { profileImageUrl: "/profiles/me.jpg" },
    } as const;
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 1 });
    await syncNativeSession(1, snapshot);
    expect(bridge.syncAuthSnapshot).not.toHaveBeenCalled();
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 2 });
    await syncNativeSession(2, snapshot);
    expect(bridge.syncAuthSnapshot).toHaveBeenCalledWith(2, snapshot.auth);
    bridge.getAppInfo.mockResolvedValueOnce({ bridgeVersion: 3 });
    await syncNativeSession(3, snapshot);
    expect(bridge.syncAppSnapshot).toHaveBeenCalledWith(3, snapshot);
    expect(bridge.syncAppSnapshot).toHaveBeenCalledOnce();
    expect(bridge.syncAuthSnapshot).toHaveBeenCalledOnce();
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
    Reflect.deleteProperty(window, "__pungdungActivation");
    Reflect.deleteProperty(window, "ReactNativeWebView");
    bridge.isWebViewBridgeAvailable = true;
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("이동 요청 도중 화면이 바뀌면 새 화면에서 이전 명령을 실행하지 않는다", async () => {
    Object.defineProperty(window, "ReactNativeWebView", { value: {}, configurable: true });
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    window.__pungdungActivation = 7;
    const opening = openNativeUrl("/home");
    window.__pungdungActivation = 8;
    expect(await opening).toBe("inactive");
    expect(bridge.openUrl).not.toHaveBeenCalled();
    expect(await openNativeUrl("/home")).toBe("done");
    expect(bridge.openUrl).toHaveBeenCalledWith("/home", 8);
  });

  it("브리지 준비 시간이 지나면 미지원과 구분하고 웹으로 다시 보내지 않는다", async () => {
    vi.useFakeTimers();
    window.ReactNativeWebView = { postMessage: vi.fn() };
    bridge.isWebViewBridgeAvailable = false;
    const result = replaceNativeUrl("/board/main");
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toBe("failed");
    expect(bridge.replaceUrl).not.toHaveBeenCalled();
  });

  it("뒤로 가기 응답이 늦어 화면이 바뀌면 기존 화면의 대체 이동을 취소한다", async () => {
    window.ReactNativeWebView = { postMessage: vi.fn() };
    window.__pungdungActivation = 1;
    bridge.isNativeMethodAvailable.mockReturnValue(true);
    bridge.goBack.mockImplementationOnce(async () => {
      window.__pungdungActivation = 2;
      return false;
    });
    await expect(goBackInNative()).resolves.toBe("inactive");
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
