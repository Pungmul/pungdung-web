import { describe, expect, it } from "vitest";

import { getTabBarLayout } from "../../../../native/src/core/navigation/tab-bar";

describe("하단 탭 레이아웃", () => {
  it.each([["board", "list"], ["chat", "room"], ["board", "detail"], ["chat", "detail"]])(
    "%s 상세 화면에서 탭을 숨겨도 목록이 확보한 하단 공간은 유지한다",
    (tab, screen) => {
      const list = getTabBarLayout(34, tab, "index");
      const detail = getTabBarLayout(34, tab, screen);
      expect(list.inDetail).toBe(false);
      expect(detail.inDetail).toBe(true);
      expect(detail.barHeight).toBe(list.barHeight);
      expect(detail.barHeight).toBe(82);
    },
  );

  it("하단 안전 영역이 없으면 기본 높이를 유지한다", () => {
    expect(getTabBarLayout(0, "index")).toEqual({ bottomInset: 0, barHeight: 56, inDetail: false });
  });
});
