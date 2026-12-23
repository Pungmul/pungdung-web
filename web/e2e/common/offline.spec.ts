import type { BrowserContext, Page, Route } from "@playwright/test";

import { expect, test } from "../fixtures/test";
import { mockAppShellHttp } from "../helpers/route-mocks";

// 오프라인 중에는 연결 확인 요청에도 앱 셸 모킹의 성공 응답이 돌아가면 안 된다.
const abortOfflineRequest = (route: Route) => route.abort("internetdisconnected");

async function goOffline(page: Page, context: BrowserContext) {
  await page.route("**/api/**", abortOfflineRequest);
  await context.setOffline(true);
}

test("COMMON-007 | 오프라인에서도 화면이 유지되고 복구된다", async ({
  page,
  context,
}) => {
  await mockAppShellHttp(page);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/home/);

  await test.step("오프라인 안내가 보이고 페이지는 유지됨", async () => {
    await goOffline(page, context);
    await expect(
      page.getByText("인터넷 연결 끊김", { exact: true })
    ).toBeVisible();
    await expect(page).not.toHaveURL("about:blank");
  });

  await test.step("온라인 복구 후 안내가 사라짐", async () => {
    await page.unroute("**/api/**", abortOfflineRequest);
    await context.setOffline(false);
    await expect(
      page.getByText("인터넷 연결 끊김", { exact: true })
    ).toHaveCount(0);
  });
});

test("COMMON-007 | standalone에서는 오프라인 재시도 버튼이 보인다", async ({
  page,
  context,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "pwa",
    "pwa 프로젝트의 standalone display-mode에서만 검증한다"
  );
  await mockAppShellHttp(page);
  await page.goto("/home");
  await goOffline(page, context);
  await expect(
    page.getByText("인터넷 연결 끊김", { exact: true })
  ).toBeVisible();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "인터넷 연결 끊김" })
      .getByRole("button", { name: "다시 시도", exact: true })
  ).toBeVisible();
});
