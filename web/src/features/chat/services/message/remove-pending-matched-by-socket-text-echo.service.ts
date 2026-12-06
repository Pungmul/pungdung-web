import type { Message, PendingMessage } from "../../types";

export function removePendingMatchedBySocketTextEcho(
  pending: PendingMessage[],
  socketMessage: Message,
  myUsername: string
): PendingMessage[] {
  if (socketMessage.senderUsername !== myUsername) return pending;
  if (socketMessage.clientId) {
    const byClientId = pending.findIndex(
      (msg) =>
        msg.state === "pending" && msg.clientId === socketMessage.clientId
    );
    if (byClientId === -1) return pending;
    return [...pending.slice(0, byClientId), ...pending.slice(byClientId + 1)];
  }
  return pending;
}
