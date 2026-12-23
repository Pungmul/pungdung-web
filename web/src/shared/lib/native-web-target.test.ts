import { describe, expect, it } from "vitest";

import { redirectSystemPath } from "../../../../native/src/app/+native-intent";
import {
  externalNavigationTarget,
  isBoardListTarget,
  isChatRoomTarget,
  isPostDetailTarget,
  normalizeIncomingLink,
  resolveExternalUrl,
  resolveWebTarget,
  shouldPushBoardList,
  tabRouteForTarget,
} from "../../../../native/src/core/navigation/web-target";

describe("네이티브 웹 경로 분류", () => {
  it("탭 주소는 추가 화면 없이 해당 탭으로 연결한다", () => {
    expect(tabRouteForTarget("/board/main")).toBe("/board");
    expect(tabRouteForTarget("/chats/r/inbox?filter=all")).toBe("/chat");
    expect(tabRouteForTarget("/home")).toBe("/");
  });

  it("목록을 새 화면에 여는 게시판에만 네이티브 로딩 화면을 표시한다", () => {
    expect(isBoardListTarget("/board/12/?tab=3")).toBe(true);
    expect(isBoardListTarget("/board/promote/l?tab=promotion-list")).toBe(true);
    expect(isBoardListTarget("/board/hot-post")).toBe(true);
    expect(isBoardListTarget("/board/main")).toBe(false);
    expect(isBoardListTarget("/board/d/12")).toBe(false);
    expect(isBoardListTarget("/board/12/search")).toBe(false);
  });

  it("게시글 상세만 공통 로딩에서 제외하고 댓글 링크도 같은 상세로 판단한다", () => {
    expect(isPostDetailTarget("/board/d/12")).toBe(true);
    expect(isPostDetailTarget("/board/d/12/?from=share#comment")).toBe(true);
    expect(isPostDetailTarget("/board/d/12/edit")).toBe(false);
    expect(isPostDetailTarget("/board/12")).toBe(false);
    expect(isPostDetailTarget("/chats/r/12")).toBe(false);
  });

  it("게시판 탭에서 여는 목록만 게시판 스택에 쌓는다", () => {
    expect(shouldPushBoardList("/board/main", "/board/2?tab=4")).toBe(true);
    expect(shouldPushBoardList("/board/main/", "/board/promote/l?tab=promotion-list")).toBe(true);
    expect(shouldPushBoardList("/board/main", "/board/d/123")).toBe(false);
    expect(shouldPushBoardList("/board/main", "/board/2/search")).toBe(false);
    expect(shouldPushBoardList("/home", "/board/2")).toBe(false);
    expect(shouldPushBoardList(null, "/board/2")).toBe(false);
  });

  it("외부 게시판 링크는 루트 스택에 열고 분류를 보존한다", () => {
    expect(redirectSystemPath({ path: "pungdung:///board/2?tab=4", initial: true }))
      .toBe("/screen?target=%2Fboard%2F2%3Ftab%3D4");
  });

  it("게시글 상세는 탭이 아닌 상세 경로로 분류한다", () => {
    expect(tabRouteForTarget("/board/d/123")).toBeNull();
  });

  it("채팅방 주소만 채팅 목록 아래에 열 경로로 분류한다", () => {
    expect(isChatRoomTarget("/chats/r/room-123?from=alarm")).toBe(true);
    expect(isChatRoomTarget("/chats/r/inbox")).toBe(false);
    expect(isChatRoomTarget("/chats/r/inbox/")).toBe(false);
    expect(tabRouteForTarget("/chats/r/inbox/")).toBe("/chat");
    expect(isChatRoomTarget("/board/d/123")).toBe(false);
  });

  it("앱 링크의 경로와 검색값 및 해시를 보존한다", () => {
    expect(normalizeIncomingLink("https://app.pungdung.kr/board/d/123?from=share#comment"))
      .toBe("/board/d/123?from=share#comment");
    expect(normalizeIncomingLink("pungdung://board/d/123?from=share"))
      .toBe("/board/d/123?from=share");
  });

  it("세 개의 슬래시로 들어온 앱 링크도 내부 경로로 변환한다", () => {
    expect(normalizeIncomingLink("pungdung:///chats/r/room")).toBe("/chats/r/room");
    expect(resolveWebTarget("https://app.pungdung.kr//other.example")).toBeNull();
  });

  it("외부 상세 링크를 상세 화면 경로로 변환한다", () => {
    expect(redirectSystemPath({ path: "https://app.pungdung.kr/board/d/123?from=share", initial: true }))
      .toBe("/screen?target=%2Fboard%2Fd%2F123%3Ffrom%3Dshare");
  });

  it("외부 탭 링크를 상세 스택이 아닌 해당 탭 경로로 변환한다", () => {
    expect(redirectSystemPath({ path: "https://app.pungdung.kr/board/main", initial: true }))
      .toBe("/board?target=%2Fboard%2Fmain");
  });

  it("외부 채팅방 링크를 채팅 탭의 방 화면으로 변환한다", () => {
    expect(redirectSystemPath({ path: "https://app.pungdung.kr/chats/r/room-123?from=alarm", initial: true }))
      .toBe("/chat/room?target=%2Fchats%2Fr%2Froom-123%3Ffrom%3Dalarm");
  });

  it("다른 도메인과 허용되지 않은 스킴은 웹 화면에 열지 않는다", () => {
    expect(resolveWebTarget("https://other.example/board/d/123")).toBeNull();
    expect(resolveWebTarget("javascript:alert(1)")).toBeNull();
    expect(normalizeIncomingLink("https://other.example/board/d/123")).toBeNull();
  });

  it("앱 링크에 사용자 정보가 있거나 다른 프로토콜에 웹 주소를 감싸면 거부한다", () => {
    expect(normalizeIncomingLink("https://user:secret@app.pungdung.kr/home")).toBeNull();
    expect(normalizeIncomingLink("pungdung://user@board/d/123")).toBeNull();
    expect(normalizeIncomingLink("blob:https://app.pungdung.kr/abc")).toBeNull();
  });

  it("활성 화면의 최상위 외부 링크만 기기에 전달하고 프레임 정보가 없으면 거부한다", () => {
    const url = "https://example.com/tickets";
    expect(externalNavigationTarget({ url, isTopFrame: true }, true)).toBe(url);
    expect(externalNavigationTarget({ url, isTopFrame: false }, true)).toBeNull();
    expect(externalNavigationTarget({ url }, true)).toBeNull();
    expect(externalNavigationTarget({ url, isTopFrame: true }, false)).toBeNull();
    expect(externalNavigationTarget({ url: "javascript:void(0)", isTopFrame: true }, true)).toBeNull();
  });

  it("외부 앱에는 웹 링크와 전화, 이메일만 전달한다", () => {
    expect(resolveExternalUrl("https://example.com/page")).toBe("https://example.com/page");
    expect(resolveExternalUrl("tel:123")).toBe("tel:123");
    expect(resolveExternalUrl("mailto:user@example.com")).toBe("mailto:user@example.com");
    for (const url of ["intent://map", "file:///tmp/test", "data:text/plain,hi", "/home",
      "https://app.pungdung.kr//other.example", "https://user@example.com/"]) {
      expect(resolveExternalUrl(url)).toBeNull();
    }
  });
});
