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

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn() }),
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

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(boardQueries.list().queryKey, []);
  const view = vi.fn();
  const list = vi.fn();
  const rows = [comment, reply];
  server.use(
    http.post("/api/posts/42/view", () => {
      view();
      return success(interaction);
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
        <PostDetailComponent postId={42} isGuest={false} content={{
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
  const refresh = screen.getByRole("button", { name: "댓글 새로고침" });
  fireEvent.click(refresh);
  await screen.findByText(/새로고침하지 못했어요/);
  expect(screen.getByText("첫 댓글")).toBeVisible();
  expect(input).toHaveValue("작성 중");
  expect(client.getQueryData(postQueries.interactionKey(42))).toEqual(interaction);
  server.use(http.get("/api/comments", () => success([])));
  fireEvent.click(refresh);
  await waitFor(() => expect(client.getQueryData(postQueries.interactionKey(42))).toEqual({
    ...interaction, commentNum: 0,
  }));
  expect(view).toHaveBeenCalledTimes(1);
});

it("새로고침하면 작성자 답글과 숨김 항목을 포함한 최신 댓글 수를 반영한다", async () => {
  const { client, view } = setup();
  await screen.findByRole("button", { name: "게시글 추천 3" });
  const key = postQueries.interactionKey(42);
  server.use(http.get("/api/comments", () => success([
    comment, { ...reply, isPostAuthor: true },
    { ...comment, commentId: 3, hide: true, isPostAuthor: false, content: "숨긴 댓글" },
  ])));
  fireEvent.click(screen.getByRole("button", { name: "댓글 새로고침" }));
  await screen.findByText("숨긴 댓글");
  expect(screen.getAllByText("(작성자)")).toHaveLength(2);
  await waitFor(() => expect(client.getQueryData(key)).toEqual({ ...interaction, commentNum: 3 }));
  expect(view).toHaveBeenCalledTimes(1);
});
