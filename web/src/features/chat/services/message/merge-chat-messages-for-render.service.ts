import type { InfiniteData } from "@tanstack/react-query";

import { removePendingMessagesShadowedByConfirmed } from "./reconcile-pending-messages.service";
import { sortMessagesOldestFirst } from "../../lib/message/compare-message-order";
import { toNumericMessageId } from "../../lib/message/parse-message-id";
import type {
  ChatLogCursorPage,
  ChatRoom,
  Message,
  PendingMessage,
} from "../../types";

interface MergeChatMessagesForRenderParams {
  cachedMessages?: Message[];
  chatRoomData?: ChatRoom;
  infiniteData?: InfiniteData<ChatLogCursorPage, unknown>;
  socketMessages: Message[];
  pendingMessages?: PendingMessage[];
  hasAuthoritativeSnapshot?: boolean;
}

/**
 * confirmed 메시지는 canonical oldest-first로 정렬하고,
 * pending 메시지는 reconcile 이후 기존처럼 배열 끝에 append합니다.
 */
export function mergeChatMessagesForRender({
  cachedMessages = [],
  chatRoomData,
  infiniteData,
  socketMessages,
  pendingMessages = [],
  hasAuthoritativeSnapshot = false,
}: MergeChatMessagesForRenderParams) {
  const messageMap = new Map<string, Message>();

  const loadedIds = infiniteData?.pages.flatMap((page) => page.messages)
    .map((message) => toNumericMessageId(message.id))
    .filter((id): id is number => id !== null) ?? [];
  const oldestLoadedId = loadedIds.length > 0 ? Math.min(...loadedIds) : null;
  const inLoadedWindow = (message: Message) => {
    if (!hasAuthoritativeSnapshot || !infiniteData) return true;
    const id = toNumericMessageId(message.id);
    return oldestLoadedId !== null && id !== null && id >= oldestLoadedId;
  };

  for (const msg of cachedMessages) {
    if (!inLoadedWindow(msg)) continue;
    messageMap.set(String(msg.id), msg);
  }

  if (infiniteData?.pages) {
    for (const page of infiniteData.pages) {
      for (const msg of page.messages ?? []) {
        messageMap.set(String(msg.id), msg);
      }
    }
  }

  if (chatRoomData?.messageList?.list) {
    for (const msg of chatRoomData.messageList.list) {
      if (!inLoadedWindow(msg)) continue;
      messageMap.set(String(msg.id), msg);
    }
  }

  for (const msg of socketMessages) {
    if (!inLoadedWindow(msg) && oldestLoadedId !== null) continue;
    messageMap.set(String(msg.id), msg);
  }

  const sortedConfirmed = sortMessagesOldestFirst(
    Array.from(messageMap.values())
  );

  const visiblePendingMessages = removePendingMessagesShadowedByConfirmed(
    pendingMessages,
    sortedConfirmed
  );

  return [...sortedConfirmed, ...visiblePendingMessages];
}
