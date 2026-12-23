import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { APP_USER_AGENT, LEAVE_GUARD_OFF, LEAVE_GUARD_ON } from "@pungdung/bridge-contract";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";

import { AlertModal } from "@/shared/components";
import { NavigationGuardRoot } from "@/shared/lib/navigation-guard-root";
import { ViewStoreProvider } from "@/shared/lib/view/view-store-provider";
import { alertStore } from "@/shared/store";

import { Editor } from "./Editor";

import { server } from "@/test/msw-server";

const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: vi.fn(() => true),
  replaceUrl: vi.fn(),
  goBack: vi.fn(),
}));
vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));

afterEach(() => {
  cleanup();
  alertStore.getState().close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  bridge.isNativeMethodAvailable.mockReset();
});

async function writePost(view: "webview" | "mobile") {
  const postMessage = vi.fn<(message: string) => void>();
  if (view === "webview") {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_USER_AGENT);
    vi.stubGlobal("ReactNativeWebView", { postMessage });
    vi.stubGlobal("__pungdungActivation", 7);
  }

  const user = userEvent.setup({ delay: null });
  const router = {
    back: vi.fn(() => history.back()),
    forward: vi.fn(),
    push: vi.fn(),
    replace: vi.fn((href: string) => history.replaceState({}, "", href)),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  };
  history.replaceState({}, "", "/board/1");
  render(
    <AppRouterContext.Provider value={router}>
      <NavigationGuardRoot>
        <ViewStoreProvider initialView={view}>
          <QueryClientProvider client={new QueryClient()}>
            <Editor boardID={1} />
            <AlertModal />
          </QueryClientProvider>
        </ViewStoreProvider>
      </NavigationGuardRoot>
    </AppRouterContext.Provider>
  );
  history.pushState({}, "", "/board/p?boardId=1");
  await user.type(screen.getByPlaceholderText("제목을 입력하세요"), "작성 중");
  fireEvent.paste(screen.getByRole("textbox", { description: "내용을 작성하세요" }), {
    clipboardData: {
      types: ["text/plain"],
      getData: (type: string) => type === "text/plain" ? "본문" : "",
    },
  });
  return { user, router, postMessage };
}

function mockCreatePost() {
  server.use(
    http.post("/api/posts", () => HttpResponse.json({
      isSuccess: true,
      code: "SUCCESS",
      message: "ok",
      response: { postId: 42 },
    }))
  );
}

it("앱에서 저장하면 작성 이탈 확인을 해제한 뒤 상세 화면으로 한 번 교체한다", async () => {
  mockCreatePost();
  const { user, router, postMessage } = await writePost("webview");
  expect(postMessage).toHaveBeenLastCalledWith(LEAVE_GUARD_ON);
  let guardAtReplace: string | undefined;
  bridge.replaceUrl.mockImplementationOnce(() => {
    guardAtReplace = postMessage.mock.lastCall?.[0];
  });

  await user.click(screen.getByRole("button", { name: "저장" }));

  await waitFor(() => expect(bridge.replaceUrl).toHaveBeenCalledExactlyOnceWith("/board/d/42", 7));
  expect(guardAtReplace).toBe(LEAVE_GUARD_OFF);
  expect(router.replace).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
});

it("저장 후 화면 이동에 실패해도 새 초안의 이탈 확인을 복원한다", async () => {
  mockCreatePost();
  const { user, postMessage } = await writePost("webview");
  bridge.replaceUrl.mockRejectedValueOnce(new Error("timeout"));
  await user.click(screen.getByRole("button", { name: "저장" }));
  await user.click(await screen.findByRole("button", { name: "머무르기" }));
  postMessage.mockClear();
  await user.type(screen.getByPlaceholderText("제목을 입력하세요"), "다음 초안");
  await waitFor(() => expect(postMessage).toHaveBeenCalledWith(LEAVE_GUARD_ON));
});

it("저장 후 이동을 재시도하면 새 글을 만들지 않고 저장된 상세로 이동한다", async () => {
  const create = vi.fn(() => HttpResponse.json({
    isSuccess: true, code: "SUCCESS", message: "ok", response: { postId: 42 },
  }));
  server.use(http.post("/api/posts", create));
  const { user } = await writePost("webview");
  bridge.replaceUrl.mockRejectedValueOnce(new Error("timeout"));
  await user.click(screen.getByRole("button", { name: "저장" }));
  await user.click(await screen.findByRole("button", { name: "다시 이동" }));
  await waitFor(() => expect(bridge.replaceUrl).toHaveBeenCalledTimes(2));
  expect(bridge.replaceUrl).toHaveBeenLastCalledWith("/board/d/42", 7);
  expect(create).toHaveBeenCalledOnce();
});

it("앱에서 작성 중 뒤로 가면 이탈 확인을 유지한 채 현재 화면의 종료만 요청한다", async () => {
  const { user, router, postMessage } = await writePost("webview");
  await user.click(screen.getByRole("button", { name: "뒤로 가기" }));

  expect(bridge.goBack).toHaveBeenCalledExactlyOnceWith(7);
  expect(postMessage).toHaveBeenLastCalledWith(LEAVE_GUARD_ON);
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByPlaceholderText("제목을 입력하세요")).toHaveValue("작성 중");
  expect(screen.getByText("본문")).toBeVisible();
});

it("웹에서 머무르면 작성 내용이 유지되고 다시 뒤로 가서 나가기를 선택하면 목록으로 돌아간다", async () => {
  const { user } = await writePost("mobile");
  const back = screen.getByRole("button", { name: "뒤로 가기" });
  const onNavigate = vi.fn();
  window.addEventListener("popstate", onNavigate, { once: true });
  await user.click(back);
  await user.click(await screen.findByRole("button", { name: "머무르기" }));
  await waitFor(() => expect(location.pathname).toBe("/board/p"));
  expect(onNavigate).not.toHaveBeenCalled();
  expect(screen.getByPlaceholderText("제목을 입력하세요")).toHaveValue("작성 중");
  expect(screen.getByText("본문")).toBeVisible();

  await user.click(back);
  await user.click(await screen.findByRole("button", { name: "나가기" }));
  expect(onNavigate).toHaveBeenCalledOnce();
  expect(location.pathname).toBe("/board/1");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bridge.goBack).not.toHaveBeenCalled();
});

it.each([
  ["웹", "mobile"],
  ["교체를 지원하지 않는 이전 앱", "webview"],
] as const)("%s에서 저장하면 확인창 없이 상세로 교체되고 뒤로 가면 목록으로 돌아간다", async (_, view) => {
  mockCreatePost();
  bridge.isNativeMethodAvailable.mockReturnValue(false);
  const { user, router } = await writePost(view);
  await user.click(screen.getByRole("button", { name: "저장" }));

  await waitFor(() => expect(location.pathname).toBe("/board/d/42"));
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/board/d/42");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bridge.replaceUrl).not.toHaveBeenCalled();
  history.back();
  await waitFor(() => expect(location.pathname).toBe("/board/1"));
});
