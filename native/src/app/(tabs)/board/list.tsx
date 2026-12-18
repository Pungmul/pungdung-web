import { useLocalSearchParams } from "expo-router";

import { WebScreen } from "../../../screen/webview/WebScreen";
import { isBoardListTarget, resolveWebTarget } from "../../../core/navigation/web-target";

export default function BoardList() {
  const { target } = useLocalSearchParams<{ target?: string }>();
  const resolved = typeof target === "string" ? resolveWebTarget(target) : null;
  return <WebScreen target={resolved && isBoardListTarget(resolved) ? resolved : "/board/main"} />;
}
