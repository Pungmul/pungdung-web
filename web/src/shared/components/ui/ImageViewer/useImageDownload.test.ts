import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openNativeAppSettings, saveNativeImage } from "@/shared/lib/native-app-info";
import { Alert, Toast } from "@/shared/store";

import { useImageDownload } from "./useImageDownload";

vi.mock("@/shared/lib/native-app-info", () => ({
  openNativeAppSettings: vi.fn(),
  saveNativeImage: vi.fn(),
}));
vi.mock("@/shared/store", () => ({
  Alert: { confirm: vi.fn() },
  Toast: { show: vi.fn() },
}));

const fetchImage = vi.fn();

beforeEach(() => {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("iPhone PungdungApp");
  vi.stubGlobal("fetch", fetchImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("이미지 뷰어의 사진 저장", () => {
  it("사진 저장 성공 후에만 완료를 안내하고 웹 다운로드를 반복하지 않는다", async () => {
    vi.mocked(saveNativeImage).mockResolvedValueOnce("saved");
    const { result } = renderHook(useImageDownload);
    await act(() => result.current.download("/poster.jpg", "포스터"));
    expect(saveNativeImage).toHaveBeenCalledWith("/poster.jpg");
    expect(fetchImage).not.toHaveBeenCalled();
    expect(Toast.show).toHaveBeenCalledWith({ message: "사진을 저장했어요." });
    expect(result.current.downloading).toBe(false);
  });

  it("저장 권한을 처음 거절하면 설정으로 보내지 않고 차단된 뒤에만 확인을 받는다", async () => {
    vi.mocked(saveNativeImage).mockResolvedValueOnce("denied").mockResolvedValueOnce("blocked");
    vi.mocked(openNativeAppSettings).mockResolvedValue("done");
    const { result } = renderHook(useImageDownload);
    await act(() => result.current.download("/post.jpg", "게시글"));
    expect(Alert.confirm).not.toHaveBeenCalled();
    await act(() => result.current.download("/post.jpg", "게시글"));
    expect(Alert.confirm).toHaveBeenCalledOnce();
    expect(openNativeAppSettings).not.toHaveBeenCalled();
    vi.mocked(Alert.confirm).mock.lastCall?.[0].onConfirm?.();
    expect(openNativeAppSettings).toHaveBeenCalledOnce();
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it.each(["busy", "inactive"] as const)("저장 결과가 %s이면 추가 안내를 띄우지 않는다", async status => {
    vi.mocked(saveNativeImage).mockResolvedValueOnce(status);
    const { result } = renderHook(useImageDownload);
    await act(() => result.current.download("/chat.jpg", "채팅"));
    expect(Toast.show).not.toHaveBeenCalled();
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it("저장 실패 후 웹으로 중복 요청하지 않고 재시도할 수 있다", async () => {
    vi.mocked(saveNativeImage).mockResolvedValueOnce("failed");
    const { result } = renderHook(useImageDownload);
    await act(() => result.current.download("/post.jpg", "게시글"));
    expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
    expect(fetchImage).not.toHaveBeenCalled();
    expect(result.current.downloading).toBe(false);
  });

  it.each(["일반 웹", "이전 앱"])("%s은 기존 브라우저 다운로드를 사용한다", async environment => {
    if (environment === "일반 웹") {
      vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Browser");
    }
    vi.mocked(saveNativeImage).mockResolvedValue("unavailable");
    fetchImage.mockResolvedValue({ ok: true, blob: async () => new Blob(["test"], { type: "image/png" }) });
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { result } = renderHook(useImageDownload);
    await act(() => result.current.download("/poster.png", "포스터"));
    expect(saveNativeImage).toHaveBeenCalledTimes(environment === "일반 웹" ? 0 : 1);
    expect(fetchImage).toHaveBeenCalledWith("/poster.png");
    expect(clicked).toHaveBeenCalledOnce();
  });
});
