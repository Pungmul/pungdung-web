import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveGuestRoutePolicy } from "./guest-board-route-policy";

const originalBaseUrl = process.env.BASE_URL;

function apiResponse(response: unknown) {
  return new Response(
    JSON.stringify({
      code: "SUCCESS",
      message: "ok",
      response,
      isSuccess: true,
    }),
    { status: 200 }
  );
}

describe("resolveGuestRoutePolicy", () => {
  afterEach(() => {
    process.env.BASE_URL = originalBaseUrl;
    vi.unstubAllGlobals();
  });

  it("게시판 목록 API의 isPublic으로 숫자 게시판 게스트 접근을 판단한다", async () => {
    process.env.BASE_URL = "https://api.example.com";
    const fetchMock = vi.fn().mockResolvedValue(
      apiResponse([
        { id: 1, parentId: null, name: "자유 게시판", description: null, isPublic: true },
        { id: 2, parentId: null, name: "비공개", description: null, isPublic: false },
      ])
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(resolveGuestRoutePolicy("/board/1")).resolves.toBe("public");
    await expect(resolveGuestRoutePolicy("/board/2")).resolves.toBe("member-only");
  });

  it("게시글 접근 판정을 페이지에 위임하고 조회수를 변경하지 않는다", async () => {
    process.env.BASE_URL = "https://api.example.com";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(resolveGuestRoutePolicy("/board/d/10")).resolves.toBe("post-detail");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("게시판 정책을 확인할 수 없으면 게스트 접근을 막는다", async () => {
    process.env.BASE_URL = "";
    await expect(resolveGuestRoutePolicy("/board/1")).resolves.toBe("member-only");
  });
});
