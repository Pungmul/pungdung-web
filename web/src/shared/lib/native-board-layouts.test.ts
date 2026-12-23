import { afterEach, describe, expect, it } from "vitest";

import { boardLayouts } from "../../../../native/src/core/bridge/board-layouts";

const layouts = {
  width: 402, dark: false,
  templates: [[{ x: 0, y: 0, width: 20, height: 8, radius: 4, color: "rgb(200, 200, 200)" }]],
  boards: [{ path: "/board/2", template: 0, title: "학교", tabs: [{ id: "3", label: "가" }, { id: "4", label: "나" }] }],
};

afterEach(() => boardLayouts.clear());

describe("앱의 게시판 로딩 레이아웃", () => {
  it("주소의 분류를 선택하고 알 수 없는 분류는 첫 항목으로 대체한다", () => {
    boardLayouts.prepare(layouts);
    expect(boardLayouts.get("/board/2?tab=4", 402, false)?.selected?.label).toBe("나");
    expect(boardLayouts.get("/board/2?tab=5", 402, false)?.selected?.label).toBe("가");
  });

  it("화면 너비, 테마, 계정이 바뀌면 이전 레이아웃을 쓰지 않는다", () => {
    boardLayouts.prepare(layouts);
    expect(boardLayouts.get("/board/2", 805, false)).toBeUndefined();
    expect(boardLayouts.get("/board/2", 402, true)).toBeUndefined();
    boardLayouts.clear();
    expect(boardLayouts.get("/board/2", 402, false)).toBeUndefined();
  });

  it("유효하지 않은 도형이나 게시글 상세 경로를 저장하지 않는다", () => {
    boardLayouts.prepare({ ...layouts, templates: [[{ ...layouts.templates[0]![0]!, width: Infinity }]] });
    expect(boardLayouts.get("/board/2", 402, false)).toBeUndefined();
    boardLayouts.prepare({ ...layouts, boards: [{ ...layouts.boards[0]!, path: "/board/d/1" }] });
    expect(boardLayouts.get("/board/d/1", 402, false)).toBeUndefined();
  });
});
