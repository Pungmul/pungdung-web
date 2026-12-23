export const BOARD_CHANGES_VERSION = 9;

const changeKinds = ["created", "updated", "deleted", "liked", "comment", "commentLiked"] as const;

export type BoardChange = {
  kind: (typeof changeKinds)[number];
  postId: number;
};

export function isBoardChange(value: unknown): value is BoardChange {
  return typeof value === "object" && value !== null &&
    "postId" in value && typeof value.postId === "number" &&
    Number.isSafeInteger(value.postId) && value.postId > 0 &&
    "kind" in value && changeKinds.some((kind) => kind === value.kind);
}

export type BoardChangesBridge = {
  recordBoardChange: (activation: number, change: BoardChange) => Promise<number>;
  // null은 보관 범위를 벗어나 전체 게시글 쿼리를 재검증해야 하는 경우다.
  readBoardChanges: (activation: number, after: number) => Promise<BoardChange[] | null>;
};
