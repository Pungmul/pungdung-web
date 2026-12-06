import { disconnectSocketManager } from "@/core/config/socket";

import { cancelChatCacheWrites, chatSendQueue } from "@/features/chat";

export async function resetClientSession() {
  cancelChatCacheWrites();
  const [, socketResult] = await Promise.allSettled([chatSendQueue.reset(), disconnectSocketManager(true)]);
  if (socketResult.status === "rejected") throw socketResult.reason;
}
