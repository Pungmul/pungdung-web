import { createContext } from "react";

const TAB_BAR_HEIGHT = 56;
const BOTTOM_INSET_REDUCTION = 8;

export const TabBarHeightContext = createContext(0);

export function getTabBarLayout(bottom: number, tab?: string, screen?: string) {
  const bottomInset = Math.max(0, bottom - BOTTOM_INSET_REDUCTION);
  const inDetail = screen === "detail" || (tab === "chat" && screen === "room") || (tab === "board" && screen === "list");
  return { barHeight: TAB_BAR_HEIGHT + bottomInset, bottomInset, inDetail };
}
