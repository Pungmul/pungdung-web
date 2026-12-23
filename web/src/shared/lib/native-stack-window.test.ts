import { describe, expect, it } from "vitest";

import { detailPath, focusedRouteKey } from "../../../../native/src/core/navigation/stack-window";

describe("웹뷰 스택 복귀", () => {
  it("게시글을 닫으면 개별 게시판이 직전 화면을 유지하는 최상단으로 돌아온다", () => {
    const board = {
      index: 2,
      routes: [{ key: "index" }, { key: "list" }, { key: "post" }],
    };
    const tabs = { index: 1, routes: [{ key: "home" }, { key: "board", state: board }] };
    const root = { routes: [{ key: "tabs", state: tabs }] };
    expect(focusedRouteKey(root)).toBe("post");
    board.index = 1;
    expect(focusedRouteKey(root)).toBe("list");
  });

  it("홈 위에 외부 링크를 열면 탭 대신 루트의 상세 화면을 선택한다", () => {
    const routes = [{ key: "tabs", state: { routes: [{ key: "home" }] } }, { key: "external" }];
    expect(focusedRouteKey({ index: 1, routes })).toBe("external");
  });

  it.each(["list", "room", "detail"])("%s에서 다음 상세 화면을 같은 스택에 쌓는다", route => {
    expect(detailPath(route)).toBe("./detail");
  });

  it.each(["index", "screen", undefined])("%s에서는 루트 상세 화면을 사용한다", route => {
    expect(detailPath(route)).toBe("/screen");
  });
});
