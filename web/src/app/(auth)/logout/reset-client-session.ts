import { disconnectSocketManager } from "@/core/config/socket";

import { chatSendQueue, clearChatCache } from "@/features/chat";

export async function resetClientSession() {
  const queuesStopped = chatSendQueue.reset();
  const socketStopped = disconnectSocketManager();
  const results = await Promise.allSettled([
    queuesStopped.then(() => clearChatCache()),
    socketStopped,
  ]);
  for (const result of results) {
    if (result.status === "rejected") console.error("로그아웃 정리 실패:", result.reason);
  }
}
