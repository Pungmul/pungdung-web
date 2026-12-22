import { isBoardChange, type BoardChange } from "@pungdung/bridge-contract";

// 오래 가려진 화면은 전체 게시글 쿼리 재검증으로 복구한다.
const HISTORY_LIMIT = 64;

export function createBoardChanges(isActive: (activation: number) => boolean) {
  let revision = 0;
  const history: BoardChange[] = [];

  return {
    getRevision: () => revision,
    clear() {
      history.length = 0;
      revision = 0;
    },
    async recordBoardChange(activation: number, change: BoardChange) {
      if (!isActive(activation) || !isBoardChange(change)) {
        throw new Error("게시글 변경을 기록할 수 없습니다.");
      }
      history.push({ postId: change.postId, kind: change.kind });
      if (history.length > HISTORY_LIMIT) history.shift();
      return ++revision;
    },
    async readBoardChanges(activation: number, after: number) {
      if (!isActive(activation)) throw new Error("이전 화면의 요청입니다.");
      if (!Number.isSafeInteger(after) || after < revision - history.length || after > revision) {
        return null;
      }
      return history.slice(history.length - (revision - after));
    },
  };
}
