import { isBoardListTarget, isPostDetailTarget } from "../../core/navigation/web-target";

export function boardSkeletonFor(target: string) {
  if (isPostDetailTarget(target)) return "post";
  if (isBoardListTarget(target)) return "board-list";
  return null;
}
