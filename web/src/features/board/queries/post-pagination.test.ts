import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";

import { describe, expect, it, vi } from "vitest";

import { boardQueries } from "./board.query";
import { fetchHotPostList, fetchMyPostList } from "../api/client";

vi.mock("../api/client", () => ({
  fetchHotPostList: vi.fn(),
  fetchMyPostList: vi.fn(),
}));

const page = {
  list: Array.from({ length: 10 }, (_, postId) => ({
    postId, title: "", content: "", thumbnail: null, imageNum: 0, viewCount: 0,
    likedNum: 0, commentNum: 0, timeSincePosted: 0, timeSincePostedText: "",
    author: "", categoryName: "",
  })),
  pageNum: 2, pageSize: 10, total: 30, hotPost: null,
  isFirstPage: false, isLastPage: false, hasPreviousPage: true, hasNextPage: true,
};

describe("게시글 무한 스크롤", () => {
  it.each([
    ["마지막 페이지 표시", { isLastPage: true }, 2, undefined],
    ["전체 개수 도달", { total: 20 }, 2, undefined],
    ["빈 응답", { list: [] }, 2, undefined],
    ["이전 페이지 반복", {}, 3, undefined],
    ["중간 페이지", {}, 2, 3],
  ] satisfies [string, Partial<typeof page>, number, number | undefined][])("%s에 맞게 다음 페이지를 결정한다", (_, changes, requested, expected) => {
    const result = { ...page, ...changes };
    const next = boardQueries.postList(1).getNextPageParam;
    expect(next(result, [result], requested, [requested])).toBe(expected);
  });

  it.each(["인기글", "내 작성글"])("%s 마지막 페이지가 꽉 차도 추가 요청하지 않는다", async (name) => {
    const last = {
      ...page, pageNum: 1, total: 10, hasNextPage: false,
      size: 10, startRow: 1, endRow: 10, pages: 1, prePage: 0, nextPage: 0,
    };
    const load = name === "인기글" ? fetchHotPostList : fetchMyPostList;
    vi.mocked(load).mockResolvedValue(last);
    const client = new QueryClient();
    const observer = name === "인기글"
      ? new InfiniteQueryObserver(client, boardQueries.hotPostList())
      : new InfiniteQueryObserver(client, boardQueries.myPostList());

    try {
      await observer.refetch();
      expect(observer.getCurrentResult().hasNextPage).toBe(false);
      await observer.fetchNextPage();
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      client.clear();
    }
  });
});
