import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { APP_USER_AGENT, CLOSE_MODAL_EVENT, MODAL_CLOSED, MODAL_OPEN } from "@pungdung/bridge-contract";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";

import { boardQueries } from "@/features/board";

import { ViewStoreProvider } from "@/shared/lib/view/view-store-provider";

import { PostDetailComponent } from "./PostDetailComponent";
import { PostLoadFailure } from "./PostLoadFailure";

import { server } from "@/test/msw-server";

const router = vi.hoisted(() => ({ back: vi.fn(), replace: vi.fn() }));
const bridge = vi.hoisted(() => ({
  isWebViewBridgeAvailable: true,
  isNativeMethodAvailable: () => true,
  goBack: vi.fn(),
}));
vi.mock("@webview-bridge/web", () => ({ linkBridge: () => bridge }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ postId: "42" }),
  usePathname: () => "/board/d/42",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "ReactNativeWebView");
  Reflect.deleteProperty(window, "__pungdungActivation");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function renderFailedPost(view: "webview" | "mobile") {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  client.setQueryData(boardQueries.list().queryKey, []);
  server.use(
    http.get("/api/posts/42", () =>
      HttpResponse.json(
        { isSuccess: false, code: "ERROR", message: "조회 실패", response: null },
        { status: 503 }
      )
    )
  );
  render(
    <ViewStoreProvider initialView={view}>
      <QueryClientProvider client={client}>
        <PostDetailComponent postId={42} isGuest={false} />
      </QueryClientProvider>
    </ViewStoreProvider>
  );
}

it("앱에서 조회 실패를 확인하면 모달 닫힘 신호를 먼저 보내고 상세 화면을 한 번만 닫는다", async () => {
  const user = userEvent.setup();
  const postMessage = vi.fn();
  window.ReactNativeWebView = { postMessage };
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_USER_AGENT);
  window.__pungdungActivation = 7;
  bridge.goBack.mockResolvedValueOnce(true);

  renderFailedPost("webview");
  expect(await screen.findByRole("dialog")).toHaveTextContent("게시글을 불러오지 못했어요");
  expect(postMessage).toHaveBeenLastCalledWith(MODAL_OPEN(false));
  expect(bridge.goBack).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "확인" }));

  expect(postMessage).toHaveBeenLastCalledWith(MODAL_CLOSED);
  expect(postMessage.mock.invocationCallOrder.at(-1)).toBeLessThan(
    bridge.goBack.mock.invocationCallOrder[0]!
  );
  expect(bridge.goBack).toHaveBeenCalledExactlyOnceWith(7);
  expect(router.back).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

it("기기 뒤로 가기로 알럿만 닫으면 글 조회를 다시 시도할 수 있다", async () => {
  const user = userEvent.setup();
  window.ReactNativeWebView = { postMessage: vi.fn() };
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_USER_AGENT);
  renderFailedPost("webview");
  await screen.findByRole("dialog");
  act(() => { window.dispatchEvent(new Event(CLOSE_MODAL_EVENT)); });

  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("게시글을 불러오지 못했어요");
  expect(bridge.goBack).not.toHaveBeenCalled();
  expect(router.back).not.toHaveBeenCalled();
  expect(router.replace).not.toHaveBeenCalled();
});

it("웹에서는 확인을 누르면 이전 화면으로 돌아간다", async () => {
  vi.spyOn(window.history, "length", "get").mockReturnValue(2);
  const user = userEvent.setup();
  renderFailedPost("mobile");
  await user.click(await screen.findByRole("button", { name: "확인" }));
  expect(bridge.goBack).not.toHaveBeenCalled();
  expect(router.back).toHaveBeenCalledOnce();
  expect(router.replace).not.toHaveBeenCalled();
});

it("이전 화면 없이 웹에서 바로 열었다면 확인 후 게시판 메인으로 이동한다", async () => {
  vi.spyOn(window.history, "length", "get").mockReturnValue(1);
  const user = userEvent.setup();
  render(<PostLoadFailure onRetry={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "확인" }));
  expect(router.replace).toHaveBeenCalledWith("/board/main");
  expect(router.back).not.toHaveBeenCalled();
});

it("공개 본문은 액션 조회 실패 후에도 남고 기존 상세 조회를 실행하지 않는다", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(boardQueries.list().queryKey, []);
  const detail = vi.fn();
  const view = vi.fn();
  server.use(
    http.get("/api/posts/42", () => {
      detail();
      return HttpResponse.error();
    }),
    http.post("/api/posts/42/view", () => {
      view();
      return HttpResponse.json(
        { isSuccess: false, code: "ERROR", message: "실패", response: null }, { status: 503 }
      );
    })
  );
  render(
    <ViewStoreProvider initialView="mobile">
      <QueryClientProvider client={client}>
        <PostDetailComponent postId={42} isGuest content={{
          postId: 42, categoryId: 1, title: "글 제목", content: "읽을 수 있는 본문",
          imageList: [], author: "글쓴이", timeSincePostedText: "방금",
        }} />
      </QueryClientProvider>
    </ViewStoreProvider>
  );
  expect(screen.getByText("읽을 수 있는 본문")).toBeInTheDocument();
  expect(await screen.findByText("추천과 댓글 수를 불러오지 못했어요.")).toBeInTheDocument();
  expect(screen.getByText("읽을 수 있는 본문")).toBeInTheDocument();
  expect(detail).not.toHaveBeenCalled();
  expect(view).toHaveBeenCalledTimes(1);
});
