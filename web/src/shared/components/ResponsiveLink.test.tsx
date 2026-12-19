import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AlertModal } from "@/shared/components/ui/AlertModal";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";
import { alertStore } from "@/shared/store/alertStore";

import { WebViewLink } from "./ResponsiveLink";

const native = vi.hoisted(() => ({
  openNativeUrl: vi.fn(),
  replaceNativeUrl: vi.fn(),
  goBackInNative: vi.fn(),
}));
const web = vi.hoisted(() => ({ prefetch: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("@/shared/lib/native-app-info", () => native);
vi.mock("next/navigation", () => ({ useRouter: () => web }));

describe("화면 이동 브리지", () => {
  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  });
  afterEach(() => {
    cleanup();
    alertStore.getState().close();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("사전 로딩을 끈 게시판 링크는 마우스를 올리거나 터치해도 미리 요청하지 않는다", () => {
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari" });
    render(<WebViewLink href="/board/hot-post" prefetch={false}>인기 게시판</WebViewLink>);
    const link = screen.getByRole("link");
    fireEvent.mouseEnter(link);
    fireEvent.touchStart(link);
    expect(web.prefetch).not.toHaveBeenCalled();
  });

  it("기본 링크는 웹에서만 마우스를 올렸을 때 사전 로딩한다", () => {
    render(<WebViewLink href="/board/1">자유 게시판</WebViewLink>);
    const link = screen.getByRole("link");
    fireEvent.mouseEnter(link);
    expect(web.prefetch).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari" });
    fireEvent.mouseEnter(link);
    expect(web.prefetch).toHaveBeenCalledExactlyOnceWith("/board/1");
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

  it.each(["push", "replace", "back"] as const)("%s 요청은 브리지 응답을 받은 뒤에만 완료된다", async (method) => {
    let respond!: () => void;
    const reply = new Promise<string>((resolve) => { respond = () => resolve("done"); });
    const request = { push: native.openNativeUrl, replace: native.replaceNativeUrl, back: native.goBackInNative }[method];
    request.mockReturnValueOnce(reply);
    const { result } = renderHook(useScreenRouter);
    const navigation = method === "back" ? result.current.back() : result.current[method]("/home");
    const complete = vi.fn();
    void navigation.then(complete);
    await Promise.resolve();
    expect(complete).not.toHaveBeenCalled();
    respond();
    await expect(navigation).resolves.toBe("done");
    expect(complete).toHaveBeenCalledOnce();
    expect(web[method]).not.toHaveBeenCalled();
  });

  it("응답을 기다리는 동안 같은 링크를 다시 눌러도 한 번만 요청한다", async () => {
    let respond!: () => void;
    native.openNativeUrl.mockReturnValueOnce(new Promise((resolve) => { respond = () => resolve("done"); }));
    render(<WebViewLink href="/board/d/1">글</WebViewLink>);
    const link = screen.getByRole("link");
    fireEvent.click(link);
    fireEvent.click(link);
    expect(native.openNativeUrl).toHaveBeenCalledOnce();
    respond();
    await waitFor(() => expect(link.hasAttribute("aria-busy")).toBe(false));
  });

  it.each(["push", "replace", "back"] as const)("%s 실패 시 오류를 안내하고 웹에서 같은 이동을 반복하지 않는다", async (method) => {
    const request = { push: native.openNativeUrl, replace: native.replaceNativeUrl, back: native.goBackInNative }[method];
    request.mockResolvedValueOnce("failed");
    const { result } = renderHook(useScreenRouter);
    const navigation = method === "back" ? result.current.back() : result.current[method]("/home");
    await expect(navigation).resolves.toBe("failed");
    expect(alertStore.getState().isOpen).toBe(true);
    expect(web[method]).not.toHaveBeenCalled();
  });

  it("이동 실패 안내를 닫고 링크를 다시 누르면 새 요청을 보낸다", async () => {
    native.openNativeUrl.mockResolvedValueOnce("failed").mockResolvedValueOnce("done");
    render(<><WebViewLink href="/board/1">게시판</WebViewLink><AlertModal /></>);
    const link = screen.getByRole("link");
    fireEvent.click(link);
    await screen.findByText("화면 이동을 확인하지 못했어요");
    expect(native.openNativeUrl).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    fireEvent.click(link);
    await waitFor(() => expect(link.hasAttribute("aria-busy")).toBe(false));
    expect(native.openNativeUrl).toHaveBeenCalledTimes(2);
    expect(web.push).not.toHaveBeenCalled();
    expect(alertStore.getState().isOpen).toBe(false);
  });

  it("네이티브 스택이 비면 브리지를 다시 호출하지 않고 웹에서만 목록으로 이동한다", async () => {
    native.goBackInNative.mockResolvedValueOnce("unavailable");
    const { result } = renderHook(useScreenRouter);
    await expect(result.current.back((router) => router.replace("/board/main"))).resolves.toBe("done");
    expect(native.replaceNativeUrl).not.toHaveBeenCalled();
    expect(web.replace).toHaveBeenCalledExactlyOnceWith("/board/main");
  });

  it("이미 떠난 화면의 요청은 새 화면에 오류나 이동을 남기지 않는다", async () => {
    native.goBackInNative.mockResolvedValueOnce("inactive");
    const { result } = renderHook(useScreenRouter);
    await expect(result.current.back()).resolves.toBe("inactive");
    expect(alertStore.getState().isOpen).toBe(false);
    expect(web.back).not.toHaveBeenCalled();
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
