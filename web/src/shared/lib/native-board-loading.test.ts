import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useBoardLoading } from "../../../../native/src/components/useBoardLoading";

vi.mock("../../../../native/node_modules/react", () => import("react"));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("네이티브 게시판 로딩 화면", () => {
  it("문서 로드 후 웹의 화면 갱신 신호를 받아 한 번만 페이드아웃한다", () => {
    const inject = vi.fn();
    const { result } = renderHook(() => useBoardLoading("/board/1"));
    act(() => result.current.onPaint());
    expect(result.current.phase).toBe("loading");
    act(() => result.current.onLoad(inject));
    expect(result.current.phase).toBe("waitingForPaint");
    act(() => result.current.onPaint());
    act(() => result.current.onLoad(inject));
    expect(result.current.phase).toBe("fading");
    expect(inject).toHaveBeenCalledOnce();
  });

  it("프레임 신호가 없어도 문서 로드를 기준으로 대기를 끝낸다", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useBoardLoading("/board/1"));
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.phase).toBe("loading");
    act(() => result.current.onLoad(vi.fn()));
    act(() => vi.runAllTimers());
    expect(result.current.phase).toBe("fading");
  });

  it("로드 실패 화면을 가리지 않고 늦은 응답을 무시한다", () => {
    const { result } = renderHook(() => useBoardLoading("/board/1"));
    act(() => result.current.onError());
    act(() => result.current.onPaint());
    expect(result.current.phase).toBeNull();
  });

  it("게시글 상세는 첫 렌더부터 스켈레톤을 표시하고 웹이 그려진 뒤에 걷는다", () => {
    const { result } = renderHook(() => useBoardLoading("/board/d/123?from=share#comment"));
    expect(result.current.kind).toBe("post");
    expect(result.current.phase).toBe("loading");
    act(() => result.current.onLoad(vi.fn()));
    expect(result.current.phase).toBe("waitingForPaint");
    act(() => result.current.onPaint());
    expect(result.current.phase).toBe("fading");
  });

  it("채팅방에는 게시판 스켈레톤이나 프레임 확인을 추가하지 않는다", () => {
    const inject = vi.fn();
    const { result } = renderHook(() => useBoardLoading("/chats/r/123"));
    act(() => result.current.onLoad(inject));
    expect(inject).not.toHaveBeenCalled();
    expect(result.current.phase).toBeNull();
  });
});
