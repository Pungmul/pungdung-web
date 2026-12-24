import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SearchResultPage } from "./[boardID]/search/_SearchResultPage";
import { HotPostList } from "./hot-post/_HotPostList";
import { MyPostListPage } from "./my-post/_MyPostListPage";

import { BoardDetailContent } from "@/features/board/components/section/BoardDetailContent/BoardDetailContent";
import { boardQueries } from "@/features/board/queries";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/features/board/api/client", () => ({
  fetchPostList: (_: number, page: number) => load(page),
  fetchSearchPostList: (_: number, __: string, page: number) => load(page),
  fetchHotPostList: load,
  fetchMyPostList: load,
}));
vi.mock("@/features/board", async () => ({
  ...await import("@/features/board/queries"),
  ...await import("@/features/board/services/flatten-infinite-pages"),
  ...await import("@/features/board/hooks/view-model/useDebouncedFetchNextPage"),
}));
vi.mock("@/features/board/hooks/actions/useRefreshBoardPosts", () => ({
  useRefreshBoardPosts: () => ({ isRefreshing: false }),
}));
vi.mock("@/features/board/hooks/state/useBoardPullToRefresh", () => ({
  useBoardPullToRefresh: () => ({ distance: 0, progress: 0 }),
}));
vi.mock("@/features/auth", () => ({}));
vi.mock("@/features/post", async () => ({
  ...await import("@/features/post/components/section/PostList"),
  ...await import("@/features/post/components/section/PostWithCategoryNameList"),
}));
vi.mock("@/features/post/components/ui/PostBox", () => ({ PostBox: () => <li>글</li> }));
vi.mock("@/features/post/components/ui/PostBoxWithCategory", () => ({ PostBoxWithCategory: () => <li>글</li> }));
vi.mock("@/features/post/components/ui/PostBoxSkeleton", () => ({ PostBoxSkeleton: () => null }));
vi.mock("@/shared/components", () => ({ ListEmptyView: () => null, Spinner: () => null }));
vi.mock("@/features/board/components/ui/HotPostBanner", () => ({ HotPostBanner: () => null }));

afterEach(() => { vi.unstubAllGlobals(); load.mockReset(); });

it.each([
  ["게시판", boardQueries.postList(1), () => <BoardDetailContent boardId={1} postListBoardId={1} isGuest={false} />],
  ["검색", boardQueries.searchPostList(1, "test"), () => <SearchResultPage boardID={1} keyword="test" />],
  ["인기글", boardQueries.hotPostList(), () => <HotPostList />],
  ["내 작성글", boardQueries.myPostList(), () => <MyPostListPage />],
] as const)("%s에서 추가 조회 실패 후 백그라운드 갱신을 거쳐도 직접 재시도할 때까지 멈춘다", async (_, options, renderList) => {
  const client = new QueryClient();
  const first = {
    total: 11, pageNum: 1, pageSize: 10, hotPost: null, hasNextPage: true,
    list: Array.from({ length: 10 }, (_, postId) => ({ postId })),
  };
  client.setQueryData([...options.queryKey], { pages: [first], pageParams: [1] });
  let finishRefresh!: () => void;
  const refreshing = new Promise<void>(resolve => { finishRefresh = resolve; });
  let retry = false;
  load.mockImplementation(async (page: number) => {
    if (page === 1) {
      await refreshing;
      return { ...first, list: first.list.slice(1) };
    }
    await new Promise(resolve => setTimeout(resolve, 20));
    if (!retry) throw new Error("502");
    return { ...first, pageNum: 2, list: [{ postId: 11 }], hasNextPage: false };
  });
  const observe = vi.fn();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      observe();
      if (observe.mock.calls.length <= 2) this.callback([{ isIntersecting: true }]);
    }
    disconnect() {}
  });
  const view = render(<QueryClientProvider client={client}>{renderList()}</QueryClientProvider>);
  try {
    await screen.findByRole("button", { name: "다시 시도" });
    expect(load.mock.calls.map(([page]) => page)).toEqual([2]);
    const refetch = client.refetchQueries({ queryKey: options.queryKey });
    const button = screen.getByRole("button", { name: "다시 시도" });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(true));
    fireEvent.click(button);
    expect(load.mock.calls.map(([page]) => page)).toEqual([2, 1]);
    await act(async () => {
      finishRefresh();
      await refetch;
    });
    await waitFor(() => expect(screen.getAllByText("글")).toHaveLength(9));
    expect(load.mock.calls.map(([page]) => page)).toEqual([2, 1]);
    retry = true;
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.getAllByText("글")).toHaveLength(10));
    expect(load.mock.calls.map(([page]) => page)).toEqual([2, 1, 2]);
    expect(observe).toHaveBeenCalledTimes(1);
  } finally {
    view.unmount();
    client.clear();
  }
});
