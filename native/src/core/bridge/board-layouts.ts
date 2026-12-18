import type { BoardLayout, BoardLayouts, SkeletonRect } from "@pungdung/bridge-contract";

import { isBoardListTarget, resolveWebTarget, WEB_BASE_URL } from "../navigation/web-target";

let prepared: BoardLayouts | undefined;

function validRect(rect: SkeletonRect) {
  if (!rect || typeof rect.color !== "string" || !/^rgba?\([\d.,%\s]{1,64}\)$/.test(rect.color)) return false;
  const dimensions = [rect.x, rect.y, rect.width, rect.height, rect.radius];
  return dimensions.every(n => Number.isFinite(n) && Math.abs(n) <= 8192) &&
    rect.width >= 0 && rect.height >= 0 && rect.radius >= 0;
}

function validText(value: unknown) {
  return typeof value === "string" && value.length <= 128;
}

function validBoard(board: BoardLayout, templates: SkeletonRect[][]) {
  if (!board || !validText(board.path) || resolveWebTarget(board.path) !== board.path || !isBoardListTarget(board.path)) return false;
  if (!Number.isInteger(board.template) || !templates[board.template]) return false;
  return validText(board.title) && Array.isArray(board.tabs) && board.tabs.length <= 64 &&
    board.tabs.every(tab => tab && validText(tab.id) && validText(tab.label));
}

function validLayouts({ width, dark, templates, boards }: BoardLayouts) {
  if (!Number.isFinite(width) || width <= 0 || width > 4096 || typeof dark !== "boolean") return false;
  if (!Array.isArray(templates) || templates.length > 8 || !Array.isArray(boards) || boards.length > 64) return false;
  return templates.every(template => Array.isArray(template) && template.length <= 128 && template.every(validRect)) &&
    boards.every(board => validBoard(board, templates));
}

export const boardLayouts = {
  prepare(layouts: BoardLayouts) {
    if (layouts && validLayouts(layouts)) prepared = layouts;
  },
  clear() {
    prepared = undefined;
  },
  get(target: string, width: number, dark: boolean) {
    if (!prepared || prepared.dark !== dark || Math.abs(prepared.width - width) > 1) return;
    const url = new URL(target, WEB_BASE_URL);
    const board = prepared.boards.find(item => item.path === url.pathname.replace(/\/+$/, ""));
    if (!board) return;
    const selected = board.tabs.find(tab => tab.id === url.searchParams.get("tab")) ?? board.tabs[0];
    return { ...board, selected, rects: prepared.templates[board.template] };
  },
};
