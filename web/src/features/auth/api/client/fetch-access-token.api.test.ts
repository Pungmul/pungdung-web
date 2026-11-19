import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchAccessToken } from "./fetch-access-token.api";

import { server } from "@/test/msw-server";

describe("fetchAccessToken", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_LOCAL_URL", "http://localhost");
    server.resetHandlers();
    server.use(http.get(
      ({ request }) => new URL(request.url).pathname === "/api/auth/token",
      () => HttpResponse.json({
        code: "SUCCESS",
        message: "토큰 조회 성공",
        response: { accessToken: "mock-access-from-msw" },
        isSuccess: true,
      }),
    ));
  });

  it("parses accessToken from GET /api/auth/token", async () => {
    const token = await fetchAccessToken();
    expect(token).toEqual({ accessToken: "mock-access-from-msw" });
  });
});
