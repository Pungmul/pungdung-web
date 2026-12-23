import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTabPreload } from "../../../../native/src/core/navigation/tab-preload";
import { session } from "../../../../native/src/core/session";

// 네이티브 훅을 웹 테스트 렌더러와 같은 React로 실행한다.
vi.mock("../../../../native/node_modules/react", () => import("react"));

afterEach(() => {
  cleanup();
  session.sync(session.activate(), {
    auth: { status: "unauthenticated", username: null, verifiedAt: 20 },
    profile: null,
  });
});

function login(username: string) {
  act(() => {
    session.sync(session.activate(), {
      auth: { status: "authenticated", username, verifiedAt: 10 },
      profile: { profileImageUrl: null },
    });
  });
}

describe("탭 사전 로딩", () => {
  it("홈이 먼저 열려도 세션 확인 전에는 스플래시를 유지한다", () => {
    session.sync(session.activate(), {
      auth: { status: "unknown", username: null, verifiedAt: null },
      profile: null,
    });
    const { result } = renderHook(useTabPreload);
    act(() => result.current.finish("/", "/home"));
    expect(result.current.next).toBeUndefined();
    expect(result.current.ready).toBe(false);
    login("테스트 계정");
    expect(result.current.next).toBe("/chat");
    expect(result.current.ready).toBe(false);
  });

  it("로그인한 사용자는 홈과 나머지 탭 네 개가 모두 열려야 스플래시를 닫는다", () => {
    login("테스트 계정");
    const { result } = renderHook(useTabPreload);
    const { finish } = result.current;
    act(() => finish("/", "/home?from=login"));
    expect(result.current.ready).toBe(false);
    act(() => finish("/chat", "/chats/r/inbox"));
    expect(result.current.next).toBe("/lightning");
    act(() => finish("/lightning", "/lightning"));
    expect(result.current.next).toBe("/board");
    act(() => finish("/board", "/board/main"));
    expect(result.current.ready).toBe(false);
    act(() => finish("/my-page", "/my-page"));
    expect(result.current.ready).toBe(true);
  });

  it("먼저 열린 탭이 실패해도 다음 탭을 준비하고 홈 로드까지 기다린다", () => {
    login("테스트 계정");
    const { result } = renderHook(useTabPreload);
    const { finish } = result.current;
    act(() => finish("/chat", null));
    expect(result.current.next).toBe("/lightning");
    act(() => finish("/lightning", "/lightning"));
    expect(result.current.next).toBe("/board");
    act(() => finish("/board", "/board/main"));
    act(() => finish("/my-page", "/my-page"));
    expect(result.current.ready).toBe(false);
    act(() => finish("/", "/home"));
    expect(result.current.ready).toBe(true);
  });

  it.each(["/login?next=/home", null])("로그인 또는 오류 화면이면 즉시 스플래시를 닫는다 (%s)", path => {
    const { result } = renderHook(useTabPreload);
    expect(result.current.ready).toBe(false);
    act(() => result.current.finish("/", path));
    expect(result.current.ready).toBe(true);
    expect(result.current.next).toBeUndefined();
  });

  it("같은 계정에서 다음 탭이 그대로면 복귀할 때 사전 로딩 값을 재사용한다", () => {
    login("첫 계정");
    const { result, rerender } = renderHook(useTabPreload);
    const initial = result.current;
    rerender();
    expect(result.current).toBe(initial);

    act(() => initial.finish("/chat", "/chats/r/inbox"));
    expect(result.current.next).toBe("/lightning");
    expect(result.current.finish).toBe(initial.finish);
  });

  it("로그인 확인 뒤 한 탭씩 준비하고 먼저 방문한 탭과 중복 완료를 건너뛴다", () => {
    const { result } = renderHook(useTabPreload);
    expect(result.current.next).toBeUndefined();
    login("첫 계정");
    expect(result.current.next).toBe("/chat");
    act(() => result.current.finish("/lightning", "/lightning"));
    expect(result.current.next).toBe("/chat");
    act(() => result.current.finish("/chat", "/chats/r/inbox"));
    act(() => result.current.finish("/chat", "/chats/r/inbox"));
    expect(result.current.next).toBe("/board");
    act(() => result.current.finish("/board", "/board/main"));
    expect(result.current.next).toBe("/my-page");
    act(() => result.current.finish("/my-page", "/my-page"));
    expect(result.current.next).toBeUndefined();
  });

  it("계정이 바뀌면 이전 탭의 뒤늦은 완료를 무시하고 채팅부터 다시 준비한다", () => {
    login("기존 계정");
    const { result } = renderHook(useTabPreload);
    const previous = result.current.finish;
    act(() => previous("/chat", "/chats/r/inbox"));
    login("새 계정");
    act(() => previous("/", null));
    act(() => previous("/chat", "/chats/r/inbox"));
    expect(result.current.ready).toBe(false);
    expect(result.current.next).toBe("/chat");
  });
});
