import { useLocalSearchParams } from "expo-router";

import { WebScreen } from "../../../core/webview/screen/WebScreen";
import { isChatRoomTarget, resolveWebTarget } from "../../../core/navigation/web-target";

export default function ChatRoom() {
  const { target } = useLocalSearchParams<{ target?: string }>();
  const resolved = typeof target === "string" ? resolveWebTarget(target) : null;
  return <WebScreen target={resolved && isChatRoomTarget(resolved) ? resolved : "/chats/r/inbox"} />;
}
