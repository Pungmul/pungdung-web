import { type AppSnapshot, isAppSnapshot, UNKNOWN_SESSION } from "@pungdung/bridge-contract";
import { describe, expect, it } from "vitest";

import { createSessionStore } from "../../../../native/src/core/session";

const account = (username: string, profileImageUrl: string | null = null) => ({
  auth: { status: "authenticated", username, verifiedAt: 10 },
  profile: { profileImageUrl },
} satisfies AppSnapshot);

describe("네이티브 세션 사본", () => {
  it("문서를 여는 중이거나 비활성화된 상태에서는 사용자와 경로가 바뀌지 않는다", () => {
    const store = createSessionStore();
    store.sync(0, account("이전"));
    const previous = store.activate();
    store.deactivate(previous);
    store.sync(previous, account("이전"));
    store.setPath(previous, "/home");
    expect(store.isActive(previous + 1)).toBe(false);
    expect(store.getSnapshot().snapshot).toEqual(UNKNOWN_SESSION);
    expect(store.getActivePath()).toBeNull();
  });

  it("현재 활성 화면의 경로만 유지하고 이탈하거나 계정을 바꾸면 비운다", () => {
    const store = createSessionStore();
    const board = store.activate("list");
    expect(store.getActiveRoute()).toBe("list");
    store.setPath(board, "/board/main");
    expect(store.getActivePath()).toBe("/board/main");
    const home = store.activate("index");
    expect(store.getActivePath()).toBeNull();
    store.setPath(home, "/home");
    store.setPath(board, "/board/main");
    store.deactivate(board);
    expect(store.getActiveRoute()).toBe("index");
    expect(store.getActivePath()).toBe("/home");
    store.deactivate(home);
    expect(store.getActiveRoute()).toBeUndefined();
    expect(store.getActivePath()).toBeNull();
    const next = store.activate("detail");
    store.setPath(next, "/board/main");
    store.sync(next, account("이전"));
    store.sync(next, account("현재"));
    expect(store.getActiveRoute()).toBeUndefined();
    expect(store.getActivePath()).toBeNull();
  });

  it("탭을 바꾼 뒤 이전 화면의 늦은 응답을 무시한다", () => {
    const store = createSessionStore();
    const old = store.activate();
    store.sync(store.activate(), account("현재"));
    store.sync(old, account("이전"));
    expect(store.getSnapshot().snapshot).toEqual(account("현재"));
  });

  it("일시적인 오류 이후에도 다른 계정으로 바뀌면 이전 웹뷰를 폐기한다", () => {
    const store = createSessionStore();
    const id = store.activate();
    store.sync(id, account("이전"));
    expect(store.sync(id, UNKNOWN_SESSION)).toBe(false);
    expect(store.sync(id, account("현재"))).toBe(true);
    expect(store.getSnapshot().generation).toBe(1);
  });

  it("로그아웃 후 이전 계정의 응답으로 로그인 상태가 되돌아가지 않는다", () => {
    const store = createSessionStore();
    const id = store.activate();
    store.sync(id, account("이전"));
    expect(store.sync(id, { auth: { status: "unauthenticated", username: null, verifiedAt: 20 }, profile: null })).toBe(true);
    store.sync(id, account("이전"));
    expect(store.getSnapshot().snapshot.auth.status).toBe("unauthenticated");
  });

  it("인증 화면에서 탭을 숨기고 홈에서 다시 표시한다", () => {
    const store = createSessionStore();
    const id = store.activate();
    store.setPath(id, "/home");
    expect(store.getSnapshot().hideTabs).toBe(false);
    store.setPath(id, "/login");
    expect(store.getSnapshot().hideTabs).toBe(true);
    store.deactivate(id);
    store.setPath(id, "/home");
    expect(store.getSnapshot().hideTabs).toBe(true);
  });

  it("사진을 수정하거나 삭제하면 화면을 재생성하지 않고 탭의 사진만 갱신한다", () => {
    const store = createSessionStore();
    const id = store.activate();
    const current = account("현재");
    store.sync(id, account("현재", "/profiles/before.jpg"));
    const updated = account("현재", "/profiles/after.jpg");
    expect(store.sync(id, updated)).toBe(false);
    expect(store.getSnapshot().snapshot).toEqual(updated);
    store.sync(id, current);
    expect(store.getSnapshot().snapshot.profile?.profileImageUrl).toBeNull();
    expect(store.getSnapshot().generation).toBe(0);
  });

  it("계정 전환 후 이전 활성 화면에서 넘어온 사진을 무시한다", () => {
    const store = createSessionStore();
    const id = store.activate();
    const old = account("이전", "/profiles/old.jpg");
    store.sync(id, old);
    store.sync(id, account("현재"));
    store.sync(id, old);
    expect(store.getSnapshot().snapshot).toEqual(account("현재"));
  });

  it("사진 주소가 같으면 인증 시각만 갱신하고 프로필 참조를 유지한다", () => {
    const store = createSessionStore();
    const id = store.activate();
    const first = account("현재", "/profiles/me.jpg");
    store.sync(id, first);
    const next = account("현재", "/profiles/me.jpg");
    next.auth.verifiedAt = 20;
    store.sync(id, next);
    expect(store.getSnapshot().snapshot.profile).toBe(first.profile);
    expect(store.getSnapshot().snapshot.auth.verifiedAt).toBe(20);
  });

  it("로그아웃이나 인증 영역에 사진이 섞인 응답을 거부한다", () => {
    const { auth, profile } = account("현재", "/profiles/me.jpg");
    expect(isAppSnapshot({ auth: { ...auth, ...profile }, profile })).toBe(false);
    expect(isAppSnapshot({ auth: UNKNOWN_SESSION.auth, profile })).toBe(false);
  });

  it.each(["file:///private/photo", "//other.example/photo", "data:image/png;base64,AA", "https://other.example/photo"])(
    "허용하지 않는 사진 주소는 브리지에서 거부한다 (%s)",
    (profileImageUrl) => {
      expect(isAppSnapshot(account("현재", profileImageUrl))).toBe(false);
    }
  );
});

describe("계정별 게시글 변경 이력", () => {
  it("비활성 화면은 기록과 조회가 불가능하고 계정 전환 시 이전 기록을 비운다", async () => {
    const store = createSessionStore();
    const first = store.activate();
    store.sync(first, account("사용자1"));
    const change = { postId: 42, kind: "updated" } as const;
    await store.boardChanges.recordBoardChange(first, change);
    const next = store.activate();
    await expect(store.boardChanges.recordBoardChange(first, change)).rejects.toThrow();
    await expect(store.boardChanges.readBoardChanges(first, 0)).rejects.toThrow();
    await expect(store.boardChanges.readBoardChanges(next, 0)).resolves.toEqual([change]);
    store.sync(next, account("사용자2"));
    await expect(store.boardChanges.readBoardChanges(store.activate(), 0)).resolves.toEqual([]);
  });

  it("잘못된 글 번호를 거부하고 브리지에 섞여 온 본문은 기록하지 않는다", async () => {
    const store = createSessionStore();
    const id = store.activate();
    const change = { kind: "liked", postId: 1, content: "본문" } as const;
    await expect(store.boardChanges.recordBoardChange(id, { ...change, postId: -1 })).rejects.toThrow();
    await store.boardChanges.recordBoardChange(id, change);
    expect(await store.boardChanges.readBoardChanges(id, 0)).toEqual([{ kind: "liked", postId: 1 }]);
  });

  it("오래된 화면은 기록 누락을 알리고 최신 화면에는 마지막 변경만 반환한다", async () => {
    const store = createSessionStore();
    const id = store.activate();
    for (let postId = 1; postId <= 65; postId++) {
      await store.boardChanges.recordBoardChange(id, { kind: "deleted", postId });
    }
    await expect(store.boardChanges.readBoardChanges(id, 0)).resolves.toBeNull();
    await expect(store.boardChanges.readBoardChanges(id, 64)).resolves.toEqual([{ kind: "deleted", postId: 65 }]);
    await expect(store.boardChanges.readBoardChanges(id, 65)).resolves.toEqual([]);
  });
});
