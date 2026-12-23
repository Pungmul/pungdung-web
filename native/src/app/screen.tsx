import { useLocalSearchParams } from "expo-router";

import { WebScreen } from "../core/webview/screen/WebScreen";
import { renderBoardSkeleton } from "../screen/board/renderBoardSkeleton";

export default function Screen() {
  const { target } = useLocalSearchParams<{ target?: string }>();
  return <WebScreen renderSkeleton={renderBoardSkeleton} target={typeof target === "string" ? target : "/home"} />;
}
