import { afterEach, expect, it, vi } from "vitest";

import { fetchPublic } from "@/core/api/server";

import { POST } from "./route";

vi.mock("@/core/api/server", async (load) => ({
  ...await load<typeof import("@/core/api/server")>(),
  fetchPublic: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("열람을 본문 없이 한 번 전달하고 응답 캐싱을 막는다", async () => {
  vi.stubEnv("BASE_URL", "https://example.com");
  const payload = { code: "OK", isSuccess: true, message: "성공", response: { postId: 7 } };
  vi.mocked(fetchPublic).mockResolvedValueOnce(Response.json(payload));
  const response = await POST(new Request("https://example.com/"), {
    params: Promise.resolve({ postId: "7" }),
  });
  expect(fetchPublic).toHaveBeenCalledExactlyOnceWith("https://example.com/api/posts/7/view", {
    method: "POST", cache: "no-store",
  });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual(payload);
});

it("잘못된 ID는 열람으로 기록하지 않는다", async () => {
  const response = await POST(new Request("https://example.com/"), {
    params: Promise.resolve({ postId: "7abc" }),
  });
  expect(response.status).toBe(400);
  expect(fetchPublic).not.toHaveBeenCalled();
});
