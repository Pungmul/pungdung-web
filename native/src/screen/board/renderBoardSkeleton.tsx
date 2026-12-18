import { boardSkeletonFor } from "./board-skeleton";
import { PostSkeleton } from "./detail/PostSkeleton";
import { BoardListSkeleton } from "./list/BoardListSkeleton";

export function renderBoardSkeleton(target: string) {
  const kind = boardSkeletonFor(target);
  if (kind === "post") return <PostSkeleton />;
  if (kind === "board-list") return <BoardListSkeleton target={target} />;
  return null;
}
