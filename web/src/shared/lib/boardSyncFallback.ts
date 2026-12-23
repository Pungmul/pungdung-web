// 브리지 전송 실패 시 같은 출처의 다른 WebView에 재조회 필요 여부만 알린다.
export const BOARD_SYNC_FALLBACK_KEY = "pungdung:board:recheck";

export function readBoardRecheck() {
  try {
    return localStorage.getItem(BOARD_SYNC_FALLBACK_KEY);
  } catch {
    return undefined;
  }
}

export function requestBoardRecheck() {
  try {
    localStorage.setItem(BOARD_SYNC_FALLBACK_KEY, Math.random().toString(36));
  } catch {
    // 저장소가 차단된 문서는 복귀할 때마다 재검증한다.
  }
}
