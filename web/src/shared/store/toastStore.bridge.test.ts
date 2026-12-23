import { afterEach, describe, expect, it, vi } from "vitest";

import { Toast, toastStore } from "./toastStore";
import { getNativeAppInfo } from "../lib/native-app-info";

const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: vi.fn(() => true),
  getAppInfo: vi.fn(),
  updateToast: vi.fn(),
}));

vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

async function prepare(version: number) {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  vi.stubGlobal("ReactNativeWebView", { postMessage: vi.fn() });
  vi.stubGlobal("__pungdungActivation", 7);
  bridge.getAppInfo.mockResolvedValue({ bridgeVersion: version, capabilities: { toast: version >= 4 } });
  await getNativeAppInfo();
}

describe("웹뷰 토스트 전달", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    toastStore.getState().hide();
    vi.clearAllMocks();
  });

  it("지원 앱은 화면 이동 전에 바로 전달하고 웹에 중복 표시하지 않는다", async () => {
    await prepare(4);
    Toast.show({ message: "저장 완료" });
    expect(bridge.updateToast).toHaveBeenCalledWith(7, {
      action: "show", toast: { id: expect.any(String), message: "저장 완료", type: "success", duration: 5000 },
    });
    Toast.hide();
    expect(bridge.updateToast).toHaveBeenLastCalledWith(7, { action: "hide" });
    expect(toastStore.getState().toasts).toEqual([]);
  });

  it.each([false, true])("브라우저와 PWA는 웹에서 즉시 표시한다 (standalone=%s)", (standalone) => {
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari", standalone });
    Toast.show({ message: "웹 안내", type: "info", duration: 0 });
    expect(toastStore.getState().toasts[0]?.message).toBe("웹 안내");
    expect(bridge.getAppInfo).not.toHaveBeenCalled();
    expect(bridge.updateToast).not.toHaveBeenCalled();
  });

  it("브리지 응답 전에 닫은 토스트는 요청 실패 후에도 다시 뜨지 않는다", async () => {
    await prepare(4);
    bridge.updateToast.mockRejectedValueOnce(new Error("전달 실패"));
    Toast.show({ message: "닫은 안내" });
    Toast.hide();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(toastStore.getState().toasts).toEqual([]);
  });

  it("이전 앱은 웹 토스트를 사용한다", async () => {
    await prepare(3);
    Toast.show({ message: "이전 앱", duration: 0 });
    await vi.waitFor(() => expect(toastStore.getState().toasts).toHaveLength(1));
    expect(bridge.updateToast).not.toHaveBeenCalled();
  });

  it("사전 로딩 중인 화면은 토스트를 표시하지 않는다", async () => {
    await prepare(4);
    vi.stubGlobal("__pungdungActivation", undefined);
    Toast.show({ message: "배경 탭" });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(bridge.updateToast).not.toHaveBeenCalled();
    expect(toastStore.getState().toasts).toEqual([]);
  });
});
