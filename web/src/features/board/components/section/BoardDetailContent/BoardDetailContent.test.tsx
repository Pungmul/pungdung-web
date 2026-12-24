import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { BoardDetailContent } from "./BoardDetailContent";
import { fetchPostList } from "../../../api/client";
import { boardQueries } from "../../../queries";

vi.mock("../../../api/client", () => ({ fetchPostList: vi.fn() }));
vi.mock("../../../hooks/actions/useRefreshBoardPosts", () => ({
  useRefreshBoardPosts: () => ({ isRefreshing: false }),
}));
vi.mock("../../../hooks/state/useBoardPullToRefresh", () => ({
  useBoardPullToRefresh: () => ({ distance: 0, progress: 0 }),
}));
vi.mock("@/features/auth", () => ({}));
vi.mock("@/features/post", async () => import("@/features/post/components/section/PostList"));
vi.mock("@/features/post/components/ui/PostBox", () => ({
  PostBox: ({ post }: { post: { title: string } }) => <li>{post.title}</li>,
}));
vi.mock("@/features/post/components/ui/PostBoxSkeleton", () => ({ PostBoxSkeleton: () => null }));
vi.mock("@/shared/components", () => ({ ListEmptyView: () => null, Spinner: () => null }));
vi.mock("../../ui/HotPostBanner", () => ({ HotPostBanner: () => null }));

afterEach(() => { vi.unstubAllGlobals(); });

it("추가 조회 실패 시 관찰을 멈추고 직접 재시도하면 남은 글을 표시한다", async () => {
  const client = new QueryClient();
  const page = {
    total: 11, pageNum: 1, pageSize: 10, hotPost: null, hasNextPage: true,
    isFirstPage: true, isLastPage: false, hasPreviousPage: false,
    list: [{
      postId: 1, title: "기존 글", content: "", thumbnail: null, imageNum: 0,
      viewCount: 0, likedNum: 0, commentNum: 0, timeSincePosted: 0,
      timeSincePostedText: "", author: "",
    }],
  };
  client.setQueryData(boardQueries.postList(1).queryKey, { pages: [page], pageParams: [1] });
  vi.mocked(fetchPostList).mockRejectedValueOnce(new Error("502")).mockResolvedValueOnce({
    ...page, pageNum: 2, isLastPage: true, hasNextPage: false,
    list: page.list.map(post => ({ ...post, postId: 11, title: "마지막 글" })),
  });
  const observe = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      observe();
      this.callback([{ isIntersecting: true }]);
    }
    disconnect() {}
  });
  const view = render(
    <QueryClientProvider client={client}>
      <BoardDetailContent boardId={1} postListBoardId={1} isGuest={false} />
    </QueryClientProvider>
  );
  try {
    const retry = await screen.findByRole("button", { name: "다시 시도" });
    expect(screen.getByText("기존 글")).toBeTruthy();
    expect(fetchPostList).toHaveBeenCalledTimes(1);
    fireEvent.click(retry);
    expect(await screen.findByText("마지막 글")).toBeTruthy();
    expect(fetchPostList).toHaveBeenCalledTimes(2);
    expect(observe).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("다시 시도")).toBeNull();
  } finally {
    view.unmount();
    client.clear();
  }
});
