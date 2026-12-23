import { useLocalSearchParams } from "expo-router";

import { WebScreen } from "../../../core/webview/screen/WebScreen";
import { isBoardListTarget, resolveWebTarget } from "../../../core/navigation/web-target";
import { renderBoardSkeleton } from "../../../screen/board/renderBoardSkeleton";

export default function BoardList() {
  const { target } = useLocalSearchParams<{ target?: string }>();
  const resolved = typeof target === "string" ? resolveWebTarget(target) : null;
  return <WebScreen renderSkeleton={renderBoardSkeleton} target={resolved && isBoardListTarget(resolved) ? resolved : "/board/main"} />;
}
