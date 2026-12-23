import { QueryClient } from "@tanstack/react-query";

import { describe, expect, it, vi } from "vitest";

import { boardLayouts, loadBoardCategories, templateIndex } from "./prepare-board-layouts";

const fetchBoardInfo = vi.hoisted(() => vi.fn());
vi.mock("@/features/board/api/client", () => ({ fetchBoardInfo }));
vi.mock("@/features/board", async () => ({
  ...await import("@/features/board/queries"),
  ...await import("@/features/board/services/derive-board-tab-state"),
  ...await import("@/features/board/constants/board-header-synthetic"),
}));

const boards = [
  { id: 1, name: "자유", isPublic: true, description: "", parentId: null },
  { id: 2, name: "학교", isPublic: false, description: "", parentId: null },
  { id: "promote", name: "홍보", isPublic: true, description: "", parentId: null },
];

describe("게시판 레이아웃 준비", () => {
  it("비회원은 공개 게시판과 공개 홍보 탭만 준비한다", () => {
    const layouts = boardLayouts(boards, true);
    expect(layouts.map(item => item.path)).toEqual(["/board/1", "/board/promote/l"]);
    expect(layouts[1]).toMatchObject({ template: templateIndex.promotions, tabs: [{ id: "promotion-list" }] });
  });

  it("글 목록 없이 게시판 정보만 조회하고 실패한 게시판의 제목도 유지한다", async () => {
    const client = new QueryClient();
    const layouts = boardLayouts(boards, false);
    fetchBoardInfo.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({
      boardInfo: { childCategories: [
        { id: 2, name: "학교" }, { id: 3, name: "동일", description: "가" }, { id: 4, name: "동일", description: "나" },
      ] },
    });
    const update = vi.fn();
    await loadBoardCategories(client, layouts, () => false, update);
    expect(fetchBoardInfo.mock.calls).toEqual([[1], [2]]);
    expect(client.getQueryCache().getAll().map(query => query.queryKey.at(-1))).toEqual(["info", "info"]);
    expect(layouts[0]).toMatchObject({ title: "자유", tabs: [] });
    expect(layouts[1]?.tabs).toEqual([{ id: "3", label: "가" }, { id: "4", label: "나" }]);
    expect(update).toHaveBeenCalledOnce();
    client.clear();
  });
});
