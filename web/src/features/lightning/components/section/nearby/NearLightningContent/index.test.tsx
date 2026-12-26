import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { NearLightningContent } from "./index";

import { HomeNearLightningAllowCta } from "@/features/home/components/section/HomeNearLightningAllowCta";

const list = vi.hoisted(() => vi.fn());
vi.mock("./NearLightningContent", () => ({ NearLightningContent: list }));
vi.mock("@/core/config/report-app-error", () => ({
  isSectionAuthError: () => false,
  reportSectionAppError: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("홈에서 근처 번개 조회가 실패해도 위치 공유를 유지하고 목록만 다시 시도할 수 있다", async () => {
  const user = userEvent.setup();
  const permission = Object.assign(new EventTarget(), { state: "prompt" });
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, permissions: { query: async () => permission } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  list.mockImplementation(() => { throw new Error("근처 번개 조회 실패"); });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NearLightningContent header={<HomeNearLightningAllowCta />} />
    </QueryClientProvider>
  );

  const retry = await screen.findByRole("button", { name: "다시 시도" });
  expect(await screen.findByRole("button", { name: "내 위치 사용" })).toBeEnabled();
  list.mockReturnValue(<p>조회한 번개</p>);
  await user.click(retry);
  expect(await screen.findByText("조회한 번개")).toBeVisible();
  expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();

  act(() => {
    permission.state = "granted";
    permission.dispatchEvent(new Event("change"));
  });
  expect(screen.queryByRole("button", { name: "내 위치 사용" })).toBeEnabled();
});
