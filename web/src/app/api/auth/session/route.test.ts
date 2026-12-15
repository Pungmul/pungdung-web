import { afterEach, describe, expect, it, vi } from "vitest";

import { updateTokenCookies } from "@/core/api/server/update-token-cookies";

import { GET } from "./route";

const jar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("@/core/api/server/update-token-cookies", () => ({ updateTokenCookies: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));

afterEach(() => {
  jar.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("앱에 전달하는 세션 상태", () => {
  it("쿠키가 없으면 회원 조회 없이 비로그인으로 응답한다", async () => {
    expect(await (await GET()).json()).toMatchObject({ auth: { status: "unauthenticated" }, profile: null });
  });
  it("액세스 토큰이 없으면 웹에서 갱신하고 확인한 사진 주소만 앱 세션에 포함한다", async () => {
    jar.set("refreshToken", { value: "refresh" });
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ response: { accessToken: "new", refreshToken: "next" } }))
      .mockResolvedValueOnce(Response.json({
        isSuccess: true, message: "성공", code: "SUCCESS",
        response: { username: "tester", profile: { fullFilePath: "/profiles/me.jpg" } },
      }));
    vi.stubGlobal("fetch", request);
    expect(await (await GET()).json()).toEqual({
      auth: { status: "authenticated", username: "tester", verifiedAt: expect.any(Number) },
      profile: { profileImageUrl: "/profiles/me.jpg" },
    });
    expect(updateTokenCookies).toHaveBeenCalledWith({ accessToken: "new", refreshToken: "next" });
    expect(request).toHaveBeenNthCalledWith(2, expect.stringContaining("/api/member"),
      expect.objectContaining({ headers: { Authorization: "Bearer new" } }));
  });
  it("갱신 후에도 인증되지 않으면 재시도하지 않고 미확인으로 둔다", async () => {
    jar.set("accessToken", { value: "expired" });
    jar.set("refreshToken", { value: "refresh" });
    const request = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ response: { accessToken: "new" } }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", request);
    expect(await (await GET()).json()).toMatchObject({ auth: { status: "unknown" }, profile: null });
    expect(request).toHaveBeenCalledTimes(3);
  });
  it("갱신 실패를 임의로 로그아웃 처리하지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("연결 실패")));
    jar.set("refreshToken", { value: "refresh" });
    expect(await (await GET()).json()).toMatchObject({ auth: { status: "unknown" }, profile: null });
  });
  it("회원 서버 오류를 인증 만료와 구분한다", async () => {
    jar.set("accessToken", { value: "token" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("연결 실패")));
    expect(await (await GET()).json()).toMatchObject({ auth: { status: "unknown" }, profile: null });
  });
  it("프로필이 없어도 인증 토큰과 이메일을 제외하고 사용자 이름만 전달한다", async () => {
    jar.set("accessToken", { value: "token" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      isSuccess: true, message: "성공", code: "SUCCESS", response: { username: "tester", email: "test@example.org" },
    })));
    expect(await (await GET()).json()).toEqual({
      auth: { status: "authenticated", username: "tester", verifiedAt: expect.any(Number) },
      profile: { profileImageUrl: null },
    });
  });
  it("기존 회원 조회 한 번으로 탭에 필요한 프로필 이미지 주소만 추가한다", async () => {
    jar.set("accessToken", { value: "token" });
    const fullFilePath = "https://pungmul-s3-bucket.s3.ap-northeast-2.amazonaws.com/profiles/me.jpg";
    const request = vi.fn().mockResolvedValue(Response.json({
      isSuccess: true, message: "성공", code: "SUCCESS",
      response: { username: "tester", email: "test@example.org", profile: { fullFilePath, id: 42 } },
    }));
    vi.stubGlobal("fetch", request);
    const result = await GET();
    expect(request).toHaveBeenCalledOnce();
    expect(result.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await result.json()).toEqual({
      auth: { status: "authenticated", username: "tester", verifiedAt: expect.any(Number) },
      profile: { profileImageUrl: fullFilePath },
    });
  });

  it.each([null, {}, { fullFilePath: "" }, { fullFilePath: "https://other.example/profile" }])(
    "프로필이 유효하지 않아도 인증 상태는 유지한다 (%j)",
    async (profile) => {
      jar.set("accessToken", { value: "token" });
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
        isSuccess: true, message: "성공", code: "SUCCESS", response: { username: "tester", profile },
      })));
      expect(await (await GET()).json()).toEqual({
        auth: { status: "authenticated", username: "tester", verifiedAt: expect.any(Number) },
        profile: { profileImageUrl: null },
      });
    }
  );
});
