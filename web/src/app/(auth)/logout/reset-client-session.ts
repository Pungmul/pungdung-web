import { disconnectSocketManager } from "@/core/config/socket";

import { cancelChatCacheWrites, chatSendQueue } from "@/features/chat";

export async function resetClientSession() {
  cancelChatCacheWrites();
  await Promise.allSettled([chatSendQueue.reset(), disconnectSocketManager(true)]);
}
