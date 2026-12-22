import { getRuntimeEnvironment } from "./view/isWebViewUserAgent";

export function shouldRefetchPostsAutomatically() {
  if (getRuntimeEnvironment() !== "webview") return true;
  // 포커스와 연결이 복구될 때 미반영 변경이 있으면 NativeBoardSync가 재조회를 맡는다.
  return window.__pungdungActivation !== 0 &&
    window.__pungdungBoardCursor === window.__pungdungBoardRevision;
}

export const postRecovery = {
  meta: { nativeBoardSync: true },
  refetchOnReconnect: shouldRefetchPostsAutomatically,
};
