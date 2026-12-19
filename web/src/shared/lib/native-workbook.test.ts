import { afterEach, expect, it, vi } from "vitest";

import { runDeviceAction } from "./native-app-info";
import { exportNativeWorkbook } from "./native-workbook";

vi.mock("./native-app-info", () => ({ runDeviceAction: vi.fn() }));

afterEach(() => {
  Reflect.deleteProperty(window, "__pungdungActivation");
  Reflect.deleteProperty(window, "ReactNativeWebView");
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const workbook = new Blob([new Uint8Array([80, 75, 3, 4, 0, 0])]);

it("웹과 지원하지 않는 앱은 브라우저 다운로드를 유지한다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Android wv" });
  window.ReactNativeWebView = { postMessage: vi.fn() };
  expect(await exportNativeWorkbook(workbook, "통계.xlsx")).toBe(false);
  expect(runDeviceAction).not.toHaveBeenCalled();
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  window.ReactNativeWebView = { postMessage: vi.fn() };
  vi.mocked(runDeviceAction).mockResolvedValueOnce("unavailable");
  expect(await exportNativeWorkbook(workbook, "통계.xlsx")).toBe(false);
});

it("엑셀 변환 도중 다른 화면으로 이동하면 파일을 전달하거나 다시 다운로드하지 않는다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  window.ReactNativeWebView = { postMessage: vi.fn() };
  window.__pungdungActivation = 3;
  const task = exportNativeWorkbook(workbook, "통계.xlsx", 3);
  window.__pungdungActivation = 4;
  expect(await task).toBe(true);
  expect(runDeviceAction).not.toHaveBeenCalled();
});

it("앱 공유가 끝나면 다운로드를 반복하지 않고 실패 시 오류를 전달한다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  window.ReactNativeWebView = { postMessage: vi.fn() };
  window.__pungdungActivation = 3;
  vi.mocked(runDeviceAction).mockResolvedValueOnce("done").mockResolvedValueOnce("failed");
  expect(await exportNativeWorkbook(workbook, "통계.xlsx", 3)).toBe(true);
  expect(runDeviceAction).toHaveBeenCalledExactlyOnceWith({ kind: "workbook", name: "통계.xlsx", base64: "UEsDBAAA" });
  await expect(exportNativeWorkbook(workbook, "통계.xlsx", 3)).rejects.toThrow("내보낼 수 없습니다");
});
