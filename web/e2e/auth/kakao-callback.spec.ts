import { expect, type Page, test } from "@playwright/test";

import { E2E_ACCESS_TOKEN } from "../helpers/auth";
import { mockAppShellHttp } from "../helpers/route-mocks";

// Next.js가 로컬 리다이렉트에 사용하는 호스트와 쿠키 발급 호스트를 맞춘다.
const CALLBACK_URL = "http://localhost:3100/kakao/callback";
const E2E_REFRESH_TOKEN = "FAKE_E2E_REFRESH_TOKEN";
const E2E_SIGN_UP_TOKEN = "FAKE_E2E_KAKAO_SIGN_UP_TOKEN";

test.use({ storageState: { cookies: [], origins: [] } });

async function cookieNames(page: Page): Promise<string[]> {
  return (await page.context().cookies()).map(({ name }) => name);
}

test("AUTH-009 | 카카오 callback 미가입 - 가입 분기 화면", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await mockAppShellHttp(page);

  await test.step("미가입 callback이면 카카오 가입 약관 화면으로 이동", async () => {
    const callback = new URL(CALLBACK_URL);
    callback.searchParams.set("need_register", "true");
    callback.searchParams.set("sign_up_token", E2E_SIGN_UP_TOKEN);

    await page.goto(callback.href);
    await expect(page).toHaveURL(/\/kakao\/sign-up$/);
    await expect(page.getByText("회원가입", { exact: true })).toBeVisible();
    await expect(page.getByText("약관동의", { exact: true })).toBeVisible();
    await expect(
      page.getByText("모든 약관에 동의합니다", { exact: true })
    ).toBeVisible();
    await expect(page).not.toHaveURL(/\/home/);

    const names = await cookieNames(page);
    expect(names).toContain("signUpToken");
    expect(names).not.toContain("accessToken");
    expect(names).not.toContain("refreshToken");
  });
});

test("AUTH-008 | 카카오 callback 기존 회원 - 세션과 목적 경로", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await mockAppShellHttp(page);

  await test.step("기존 회원 callback이면 홈과 세션 쿠키", async () => {
    const callback = new URL(CALLBACK_URL);
    callback.searchParams.set("token", E2E_ACCESS_TOKEN);
    callback.searchParams.set("refresh_token", E2E_REFRESH_TOKEN);
    callback.searchParams.set("redirectURL", "/home");

    await page.goto(callback.href);

    await expect(page).toHaveURL(/\/home$/);
    await expect
      .poll(async () => (await context.cookies()).map(({ name }) => name).sort())
      .toEqual(expect.arrayContaining(["accessToken", "refreshToken"]));
    expect((await context.cookies()).map(({ name }) => name)).not.toContain(
      "signUpToken"
    );
  });
});
