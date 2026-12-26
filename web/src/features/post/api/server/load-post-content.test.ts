import { afterEach, expect, it, vi } from "vitest";

import { loadPostContent } from "./load-post-content";

const body = {
  postId: 7, categoryId: 3, title: null, content: "본문", isPublic: true,
  hide: false, imageList: [], createdAt: "2026-12-27T10:00:00",
};

function upstream(response: unknown, status = 200, code = "OK") {
  const fetch = vi.fn(async () => Response.json({
    response, code, message: "결과", isSuccess: status === 200,
  }, { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("같은 글도 요청마다 원본을 조회하고 공개 본문만 반환한다", async () => {
  vi.stubEnv("BASE_URL", "https://example.com");
  const fetch = upstream({ ...body, isWriter: true, likedNum: 3 });
  const result = await loadPostContent(7);
  expect(result).toMatchObject({ kind: "public", content: { title: "", content: "본문" } });
  expect(result).not.toHaveProperty("content.isWriter");
  expect(result).not.toHaveProperty("content.likedNum");
  expect(fetch).toHaveBeenCalledWith("https://example.com/api/posts/7/content", { cache: "no-store" });
  expect(await loadPostContent(7)).toEqual(result);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
  [404, "POST_018", "legacy"],
  [404, "OTHER", "error"],
  [503, "POST_018", "error"],
] as const)("응답 %i %s 처리", async (status, code, kind) => {
  upstream(null, status, code);
  expect(await loadPostContent(7)).toEqual({ kind });
});

it.each([{ hide: true }, { isPublic: false }, { postId: 8 }])("공개 본문 조건 불일치 시 차단한다 %o", async (patch) => {
  upstream({ ...body, ...patch });
  expect(await loadPostContent(7)).toEqual({ kind: "error" });
});
