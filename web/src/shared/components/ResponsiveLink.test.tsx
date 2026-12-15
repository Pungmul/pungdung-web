import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useScreenRouter } from "@/shared/lib/useScreenRouter";

import { WebViewLink } from "./ResponsiveLink";

const native = vi.hoisted(() => ({
  openNativeUrl: vi.fn(),
  replaceNativeUrl: vi.fn(),
  goBackInNative: vi.fn(),
}));
const web = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("@/shared/lib/native-app-info", () => native);
vi.mock("next/navigation", () => ({ useRouter: () => web }));

describe("화면 이동 브리지", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("채팅 목록의 방 링크를 누르면 네이티브에 한 번만 push를 요청한다", async () => {
    native.openNativeUrl.mockResolvedValue("done");
    render(<WebViewLink href="/chats/r/room-1">방 열기</WebViewLink>);
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(native.openNativeUrl).toHaveBeenCalledExactlyOnceWith("/chats/r/room-1"));
    expect(native.replaceNativeUrl).not.toHaveBeenCalled();
    expect(web.push).not.toHaveBeenCalled();
  });

  it("글쓰기에서 로그인 안내가 이동을 취소하면 앱에도 요청하지 않는다", () => {
    render(<WebViewLink href="/board/p" onClick={(event) => event.preventDefault()}>글쓰기</WebViewLink>);
    fireEvent.click(screen.getByRole("link"));
    expect(native.openNativeUrl).not.toHaveBeenCalled();
    expect(web.push).not.toHaveBeenCalled();
  });

  it("교체할 화면의 쿼리와 해시를 보존하고 웹 이력을 추가하지 않는다", () => {
    native.replaceNativeUrl.mockResolvedValue("done");
    render(<WebViewLink replace href={{ pathname: "/board/d/1", query: { from: "home" }, hash: "reply" }}>글</WebViewLink>);
    fireEvent.click(screen.getByRole("link"));
    expect(native.replaceNativeUrl).toHaveBeenCalledWith("/board/d/1?from=home#reply");
    expect(web.replace).not.toHaveBeenCalled();
  });

  it("이전 앱이 지원하지 않는 이동은 웹으로 한 번만 처리한다", async () => {
    native.openNativeUrl.mockResolvedValue("unavailable");
    const { result } = renderHook(useScreenRouter);
    result.current.push("/my-page/edit", { scroll: false });
    await waitFor(() => expect(web.push).toHaveBeenCalledWith("/my-page/edit", { scroll: false }));
    expect(web.push).toHaveBeenCalledOnce();
  });

  it("네이티브 뒤로 가기가 성공하면 웹 이력을 변경하지 않는다", async () => {
    native.goBackInNative.mockResolvedValue("done");
    const { result } = renderHook(useScreenRouter);
    result.current.back();
    await waitFor(() => expect(native.goBackInNative).toHaveBeenCalledOnce());
    expect(web.back).not.toHaveBeenCalled();
  });

  it("일반 브라우저와 PWA에서는 네이티브 호출 없이 웹 화면을 연다", () => {
    for (const standalone of [false, true]) {
      vi.stubGlobal("navigator", { userAgent: "Mobile Safari", standalone });
      const { result } = renderHook(useScreenRouter);
      result.current.push("/lightning/build");
    }
    expect(native.openNativeUrl).not.toHaveBeenCalled();
    expect(web.push).toHaveBeenCalledTimes(2);
  });
});
