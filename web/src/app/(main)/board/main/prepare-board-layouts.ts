import type { QueryClient } from "@tanstack/react-query";

import type { BoardLayout, SkeletonRect } from "@pungdung/bridge-contract";

import { BOARD_HEADER_SYNTHETIC_BY_SEGMENT, boardQueries, type BoardSummary, boardTabLabel, getEffectiveBoardTabCategories } from "@/features/board";

import { PROMOTION_TABS } from "@/features/promotion/constants";

// 화면 밖에서 실제 웹 로딩 컴포넌트의 배경만 읽는다. 텍스트와 이미지는 수집하지 않는다.
export function measureSkeleton(container: Element): SkeletonRect[] {
  const origin = container.getBoundingClientRect();
  const rects: SkeletonRect[] = [];
  for (const element of container.querySelectorAll("*")) {
    const style = getComputedStyle(element);
    const color = style.backgroundColor;
    if (color === "rgba(0, 0, 0, 0)" || color === "transparent") continue;
    const bounds = element.getBoundingClientRect();
    const y = Math.round(bounds.top - origin.top);
    if (y >= window.innerHeight || !bounds.width || !bounds.height) continue;
    rects.push({
      x: Math.round(bounds.left - origin.left), y,
      width: Math.round(bounds.width), height: Math.round(bounds.height),
      radius: Math.min(parseFloat(style.borderTopLeftRadius) || 0, bounds.height / 2),
      color,
    });
  }
  return rects;
}

export const templateIndex = { board: 0, posts: 1, promotions: 2, upcoming: 3 };

export function boardLayouts(boards: BoardSummary[], isGuest: boolean): BoardLayout[] {
  const layouts: BoardLayout[] = boards.flatMap(board =>
    typeof board.id === "number" && (!isGuest || board.isPublic)
      ? [{ path: `/board/${board.id}`, title: board.name, tabs: [], template: templateIndex.board }]
      : [],
  );
  const extra = (path: string, key: string, template: number, tabs: BoardLayout["tabs"] = []) => {
    const title = BOARD_HEADER_SYNTHETIC_BY_SEGMENT[key]?.name;
    if (title) layouts.push({ path, title, template, tabs });
  };
  if (boards.some(board => board.id === "promote" && (!isGuest || board.isPublic))) {
    extra("/board/promote/l", "promote", templateIndex.promotions, PROMOTION_TABS
      .filter(tab => !isGuest || tab.value === "promotion-list")
      .map(tab => ({ id: tab.value, label: tab.label })));
  }
  if (!isGuest) {
    for (const key of ["my-post", "my-comment", "hot-post"]) extra(`/board/${key}`, key, templateIndex.posts);
    extra("/board/promote/upcoming", "upcoming-performance", templateIndex.upcoming);
  }
  return layouts;
}

export async function loadBoardCategories(client: QueryClient, layouts: BoardLayout[], stopped: () => boolean, updated: () => void) {
  const queue = layouts.filter(layout => layout.template === templateIndex.board);
  async function worker() {
    while (!stopped()) {
      const layout = queue.shift();
      if (!layout) break;
      const id = Number(layout.path.split("/").pop());
      const data = await client.fetchQuery({ ...boardQueries.boardInfo(id), retry: false }).catch(() => null);
      if (!data || stopped()) continue;
      const categories = getEffectiveBoardTabCategories(id, data.boardInfo.childCategories);
      layout.tabs = categories.map(category => ({
        id: String(category.id),
        label: boardTabLabel(category, categories),
      }));
      if (layout.tabs.length) updated();
    }
  }
  await Promise.all([worker(), worker()]);
}
