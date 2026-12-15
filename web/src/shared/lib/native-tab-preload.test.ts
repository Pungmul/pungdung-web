import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useTabPreload } from "../../../../native/src/navigation/tab-preload";
import { session } from "../../../../native/src/session";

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
  it("같은 계정에서 다음 탭이 그대로면 복귀할 때 사전 로딩 값을 재사용한다", () => {
    login("첫 계정");
    const { result, rerender } = renderHook(useTabPreload);
    const initial = result.current;
    rerender();
    expect(result.current).toBe(initial);

    act(() => initial.finish("/chat"));
    expect(result.current.next).toBe("/board");
    expect(result.current.finish).toBe(initial.finish);
  });

  it("로그인 확인 뒤 한 탭씩 준비하고 먼저 방문한 탭과 중복 완료를 건너뛴다", () => {
    const { result } = renderHook(useTabPreload);
    expect(result.current.next).toBeUndefined();
    login("첫 계정");
    expect(result.current.next).toBe("/chat");
    act(() => result.current.finish("/lightning"));
    expect(result.current.next).toBe("/chat");
    act(() => result.current.finish("/chat"));
    act(() => result.current.finish("/chat"));
    expect(result.current.next).toBe("/board");
    act(() => result.current.finish("/board"));
    expect(result.current.next).toBe("/my-page");
    act(() => result.current.finish("/my-page"));
    expect(result.current.next).toBeUndefined();
  });

  it("계정이 바뀌면 이전 탭의 뒤늦은 완료를 무시하고 채팅부터 다시 준비한다", () => {
    login("기존 계정");
    const { result } = renderHook(useTabPreload);
    const previous = result.current.finish;
    act(() => previous("/chat"));
    login("새 계정");
    act(() => previous("/chat"));
    expect(result.current.next).toBe("/chat");
  });
});
