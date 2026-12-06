import type { Message, PendingMessage } from "../../types";

export function removePendingMessagesShadowedByConfirmed(
  pendingMessages: readonly PendingMessage[],
  confirmedMessages: readonly Message[]
): PendingMessage[] {
  const confirmedClientIds = new Set(
    confirmedMessages.map((message) => message.clientId).filter((id): id is string => Boolean(id))
  );
  return pendingMessages.filter((pending) =>
    pending.state !== "pending" || !pending.clientId || !confirmedClientIds.has(pending.clientId)
  );
}
