import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const jar = vi.hoisted(() => new Map<string, { value: string }>());
vi.mock("next/headers", () => ({ cookies: async () => jar }));

afterEach(() => {
  jar.clear();
  vi.unstubAllGlobals();
});

describe("앱에 전달하는 세션 상태", () => {
  it("쿠키가 없으면 회원 조회 없이 비로그인으로 응답한다", async () => {
    expect(await (await GET()).json()).toMatchObject({ status: "unauthenticated" });
  });
  it("갱신 가능한 세션을 임의로 로그아웃하지 않는다", async () => {
    jar.set("refreshToken", { value: "refresh" });
    expect(await (await GET()).json()).toMatchObject({ status: "unknown" });
  });
  it("회원 서버 오류를 인증 만료와 구분한다", async () => {
    jar.set("accessToken", { value: "token" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("연결 실패")));
    expect(await (await GET()).json()).toMatchObject({ status: "unknown" });
  });
  it("인증 토큰과 프로필을 제외하고 확인된 사용자 이름만 전달한다", async () => {
    jar.set("accessToken", { value: "token" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      isSuccess: true, message: "성공", code: "SUCCESS", response: { username: "tester", email: "test@example.org" },
    })));
    expect(await (await GET()).json()).toEqual({
      status: "authenticated", username: "tester", verifiedAt: expect.any(Number),
    });
  });
});
