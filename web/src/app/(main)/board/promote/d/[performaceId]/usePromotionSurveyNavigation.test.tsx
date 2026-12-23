import { APP_ACTIVE_EVENT, APP_USER_AGENT } from "@pungdung/bridge-contract";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { promotionQueries } from "@/features/promotion/queries";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";
import { finishPromotionSurvey, useOpenPromotionSurvey } from "./usePromotionSurveyNavigation";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("@/shared/lib/useScreenRouter", () => ({ useScreenRouter: () => router }));

afterEach(() => {
  history.replaceState({}, "", "/");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("상세에서 연 설문은 신청 후 닫고 복귀한 상세와 신청 목록을 갱신한다", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_USER_AGENT);
  const client = new QueryClient();
  const key = promotionQueries.upcomingList().queryKey;
  const detail = promotionQueries.detail("123").queryKey;
  client.setQueryData(key, []);
  client.setQueryData([...detail], {});
  const { result, unmount } = renderHook(() => ({ open: useOpenPromotionSurvey("123"), router: useScreenRouter() }), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  router.push.mockResolvedValue("done");
  await result.current.open();
  const target = "/board/promote/d/123/survey?from=detail";
  expect(router.push).toHaveBeenCalledWith(target);
  history.replaceState({}, "", target);
  await finishPromotionSurvey(result.current.router, "123");
  expect(router.back).toHaveBeenCalledOnce();
  expect(router.replace).not.toHaveBeenCalled();
  act(() => { window.dispatchEvent(new Event(APP_ACTIVE_EVENT)); });
  expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  expect(client.getQueryState(detail)?.isInvalidated).toBe(true);
  unmount();
  client.clear();
});

it("앱에서 설문으로 직접 진입하면 신청 후 상세로 교체한다", async () => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_USER_AGENT);
  const { result, unmount } = renderHook(useScreenRouter);
  await finishPromotionSurvey(result.current, "123");
  expect(router.replace).toHaveBeenCalledWith("/board/promote/d/123");
  expect(router.back).not.toHaveBeenCalled();
  unmount();
});
