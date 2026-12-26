import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";

import { boardQueries } from "@/features/board";

import { ViewStoreProvider } from "@/shared/lib/view/view-store-provider";

import { PostDetailComponent } from "./PostDetailComponent";
import { postQueries } from "../../../queries";

import { server } from "@/test/msw-server";

const refreshRoute = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), refresh: refreshRoute }),
  useParams: () => ({ postId: "42" }),
  usePathname: () => "/board/d/42",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

const comment = {
  commentId: 1, postId: 42, parentId: null, content: "첫 댓글", userName: "장구",
  deleted: false, hide: false, anonymity: true, likedNum: 0, isLiked: false,
  isMine: false, isPostAuthor: true, createdAt: "12/27 10:00",
};
const reply = {
  ...comment, commentId: 2, parentId: 1, content: "답글", userName: "북",
  isMine: true, isPostAuthor: false,
};
const interaction = {
  postId: 42, isLiked: true, isWriter: false, likedNum: 3, viewCount: 12, commentNum: 2,
};

function success(response: unknown) {
  return HttpResponse.json({ isSuccess: true, code: "OK", message: "ok", response });
}

function setup({ isGuest = false, legacy = false } = {}) {
  refreshRoute.mockClear();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(boardQueries.list().queryKey, []);
  const view = vi.fn();
  const list = vi.fn();
  const rows = [comment, reply];
  server.use(
    http.post("/api/posts/42/view", () => {
      view();
      return success({ ...interaction, likedNum: 2 + view.mock.calls.length });
    }),
    http.get("/api/comments", () => {
      list();
      return success(rows);
    }),
    http.post("/api/posts/42/comment", () => {
      rows.push({ ...comment, commentId: 3, content: "새 댓글", isMine: true, isPostAuthor: false });
      return success(null);
    })
  );
  render(
    <ViewStoreProvider initialView="mobile">
      <QueryClientProvider client={client}>
        <PostDetailComponent postId={42} isGuest={isGuest} content={legacy ? undefined : {
          postId: 42, categoryId: 1, title: "제목", content: "본문",
          imageList: [], author: "장구", timeSincePostedText: "방금",
        }} />
      </QueryClientProvider>
    </ViewStoreProvider>
  );
  return { client, view, list };
}

it("작성자 배지와 내 답글 메뉴를 구분하고 작성 후 댓글 수만 갱신한다", async () => {
  const { client, view, list } = setup();
  const user = userEvent.setup();
  expect((await screen.findByText("장구", { selector: "span" })).parentElement).toHaveClass("text-primary");
  expect(screen.getAllByText("(작성자)")).toHaveLength(1);
  expect(screen.getByText("북").parentElement).toHaveClass("text-grey-800");
  await user.click(screen.getByRole("button", { name: "대댓글 메뉴" }));
  expect(screen.getByRole("menuitem", { name: "삭제" })).toBeVisible();
  expect(screen.queryByRole("menuitem", { name: "신고" })).toBeNull();
  const input = screen.getByPlaceholderText("댓글을 입력하세요...");
  fireEvent.change(input, { target: { value: "새 댓글" } });
  fireEvent.submit(input.closest("form")!);
  await screen.findByText("새 댓글");
  await waitFor(() => expect(client.getQueryData(postQueries.interactionKey(42))).toEqual({
    ...interaction, commentNum: 3,
  }));
  expect(list).toHaveBeenCalledTimes(2);
  expect(view).toHaveBeenCalledTimes(1);
});

it("새로고침 실패 시 댓글과 입력 내용을 유지하고 재시도 시 빈 목록도 반영한다", async () => {
  const { client, view } = setup();
  const input = await screen.findByPlaceholderText("댓글을 입력하세요...");
  await screen.findByRole("button", { name: "게시글 추천 3" });
  fireEvent.change(input, { target: { value: "작성 중" } });
  server.use(http.get("/api/comments", () => HttpResponse.error()));
  const refresh = screen.getByRole("button", { name: "게시글 새로고침" });
  fireEvent.click(refresh);
  await screen.findByText(/새로고침하지 못했어요/);
  expect(screen.getByText("첫 댓글")).toBeVisible();
  expect(input).toHaveValue("작성 중");
  await waitFor(() => expect(refresh).toBeEnabled());
  expect(client.getQueryData(postQueries.interactionKey(42))).toEqual({ ...interaction, likedNum: 4 });
  server.use(http.get("/api/comments", () => success([])));
  fireEvent.click(refresh);
  await waitFor(() => expect(client.getQueryData(postQueries.interactionKey(42))).toEqual({
    ...interaction, likedNum: 5, commentNum: 0,
  }));
  expect(view).toHaveBeenCalledTimes(3);
});

it("새로고침하면 작성자 답글과 숨김 항목을 포함한 최신 댓글 수를 반영한다", async () => {
  const { client, view } = setup();
  await screen.findByRole("button", { name: "게시글 추천 3" });
  const key = postQueries.interactionKey(42);
  server.use(http.get("/api/comments", () => success([
    comment, { ...reply, isPostAuthor: true },
    { ...comment, commentId: 3, hide: true, isPostAuthor: false, content: "숨긴 댓글" },
  ])));
  fireEvent.click(screen.getByRole("button", { name: "게시글 새로고침" }));
  await screen.findByText("숨긴 댓글");
  expect(screen.getAllByText("(작성자)")).toHaveLength(2);
  await waitFor(() => expect(client.getQueryData(key)).toEqual({ ...interaction, likedNum: 4, commentNum: 3 }));
  expect(view).toHaveBeenCalledTimes(2);
  expect(refreshRoute).toHaveBeenCalledTimes(1);
});

it("비회원도 본문과 액션을 갱신하고 댓글은 요청하지 않는다", async () => {
  const { view, list } = setup({ isGuest: true });
  const refresh = screen.getByRole("button", { name: "게시글 새로고침" });
  await waitFor(() => expect(view).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(refresh).toBeEnabled());
  fireEvent.click(refresh);
  await waitFor(() => expect(view).toHaveBeenCalledTimes(2));
  expect(refreshRoute).toHaveBeenCalledTimes(1);
  expect(list).not.toHaveBeenCalled();
});

it("비공개 글은 통합 상세와 댓글만 다시 요청한다", async () => {
  const detail = vi.fn();
  server.use(http.get("/api/posts/42", () => {
    detail();
    return success({
      ...interaction, title: "제목", content: `비공개 본문 ${detail.mock.calls.length}`,
      categoryId: 1, author: "장구", imageList: [], timeSincePosted: 0, timeSincePostedText: "방금",
    });
  }));
  const { view, list } = setup({ legacy: true });
  await screen.findByText("첫 댓글");
  fireEvent.click(screen.getByRole("button", { name: "게시글 새로고침" }));
  await screen.findByText("비공개 본문 2");
  expect(list).toHaveBeenCalledTimes(2);
  expect(view).not.toHaveBeenCalled();
  expect(refreshRoute).not.toHaveBeenCalled();
});

it("액션 새로고침에 실패해도 이전 추천 수를 유지하고 자동 재시도하지 않는다", async () => {
  setup();
  await screen.findByRole("button", { name: "게시글 추천 3" });
  const failure = vi.fn(() => HttpResponse.error());
  server.use(http.post("/api/posts/42/view", failure));
  fireEvent.click(screen.getByRole("button", { name: "게시글 새로고침" }));
  await screen.findByText(/새로고침하지 못했어요/);
  expect(screen.getByRole("button", { name: "게시글 추천 3" })).toBeVisible();
  expect(failure).toHaveBeenCalledTimes(1);
});

it("같은 게시글의 추천 변경과 새로고침이 서로의 응답을 덮어쓰지 않는다", async () => {
  setup();
  const like = await screen.findByRole("button", { name: "게시글 추천 3" });
  const refresh = screen.getByRole("button", { name: "게시글 새로고침" });
  await waitFor(() => expect(refresh).toBeEnabled());

  let finishView!: () => void;
  let finishLike!: () => void;
  const viewing = new Promise<void>((resolve) => { finishView = resolve; });
  const liking = new Promise<void>((resolve) => { finishLike = resolve; });
  server.use(
    http.post("/api/posts/42/view", async () => {
      await viewing;
      return success(interaction);
    }),
    http.post("/api/posts/42/like", async () => {
      await liking;
      return success({ postId: 42, liked: false, likedNum: 2 });
    })
  );

  fireEvent.click(refresh);
  await waitFor(() => expect(like).toBeDisabled());
  finishView();
  await waitFor(() => expect(refresh).toBeEnabled());
  expect(like).toBeEnabled();

  fireEvent.click(like);
  await waitFor(() => expect(refresh).toBeDisabled());
  finishLike();
  await waitFor(() => expect(refresh).toBeEnabled());
  expect(like).toHaveAttribute("aria-pressed", "false");
  expect(like).toHaveTextContent("2");
});
