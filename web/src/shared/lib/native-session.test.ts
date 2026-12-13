import { describe, expect, it } from "vitest";
import { UNKNOWN_SESSION, type AuthSnapshot } from "@pungdung/bridge-contract";
import { createSessionStore } from "../../../../native/src/session";

const account = (username: string): AuthSnapshot => ({
  status: "authenticated", username, verifiedAt: 10,
});

describe("네이티브 세션 사본", () => {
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
    expect(store.sync(id, { status: "unauthenticated", username: null, verifiedAt: 20 })).toBe(true);
    store.sync(id, account("이전"));
    expect(store.getSnapshot().snapshot.status).toBe("unauthenticated");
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
});
