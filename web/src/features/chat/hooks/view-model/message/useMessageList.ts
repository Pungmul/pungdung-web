import { useMemo } from "react";

import { InfiniteData } from "@tanstack/react-query";

import { mergeChatMessagesForRender } from "../../../services";
import type {
  ChatLogCursorPage,
  ChatRoom,
  Message,
  PendingMessage,
} from "../../../types";

interface UseMessageListProps {
  cachedMessages?: Message[];
  chatRoomData?: ChatRoom;
  infiniteData?: InfiniteData<ChatLogCursorPage, unknown> | undefined;
  socketMessages: Message[];
  pendingMessages?: PendingMessage[];
  hasAuthoritativeSnapshot?: boolean;
}

export const useMessageList = ({
  cachedMessages,
  chatRoomData,
  infiniteData,
  socketMessages,
  pendingMessages = [],
  hasAuthoritativeSnapshot = false,
}: UseMessageListProps) => {
  return useMemo(
    () =>
      mergeChatMessagesForRender({
        ...(cachedMessages !== undefined ? { cachedMessages } : {}),
        ...(chatRoomData !== undefined ? { chatRoomData } : {}),
        ...(infiniteData !== undefined ? { infiniteData } : {}),
        socketMessages,
        pendingMessages,
        hasAuthoritativeSnapshot,
      }),
    [
      cachedMessages,
      chatRoomData,
      infiniteData,
      socketMessages,
      pendingMessages,
      hasAuthoritativeSnapshot,
    ]
  );
};
