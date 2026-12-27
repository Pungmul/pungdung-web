"use client";
import { useCallback, useEffect, useRef } from "react";

import { useQuery } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";

import { useSocketSubscription } from "@pungdung/worker-socket-bridge/react";

import {
  createSocketContractError,
  reportAppError,
} from "@/core/config/report-app-error";

import { myPageQueries } from "@/features/my-page";

import { chatQueries } from "../queries";
import { mergeRoomListSocketNotification } from "../services";
import { useChatRoomStore } from "../store";

import { chatRoomUpdateMessageSchema } from "./socket-message.schema";
import { useApplyResetRoomUnreadCount } from "../hooks/actions/chat-room-list/useApplyResetRoomUnreadCount";
import type { ChatRoomListItem } from "../types/chat-room.types";


export function useRoomListTopic() {
  const { data } = useQuery(myPageQueries.info());
  return data?.username ? `/sub/chat/notification/${data.username}` : undefined;
}

export function useRoomListSocket() {
  const topic = useRoomListTopic();
  const queryClient = useQueryClient();
  const { applyResetRoomUnreadCount } = useApplyResetRoomUnreadCount();

  const currentChatRoomId = useChatRoomStore((state) => state.focusingRoomId);
  const idRef = useRef<string>(currentChatRoomId);

  useEffect(() => {
    idRef.current = currentChatRoomId;
  }, [currentChatRoomId]);

  const receiveMessage = useCallback(
    (raw: unknown) => {
      const parsed = chatRoomUpdateMessageSchema.safeParse(raw);
      if (!parsed.success) {
        reportAppError(createSocketContractError(parsed.error.issues), {
          boundary: "api",
          feature: "chat",
          endpoint: "/sub/chat/notification",
        });
        return;
      }

      if (parsed.data.type === "READ") {
        void applyResetRoomUnreadCount(parsed.data.chatRoomUUID);
        return;
      }

      const listKey = chatQueries.roomList().queryKey;
      const oldData = queryClient.getQueryData<ChatRoomListItem[]>(listKey);
      const result = mergeRoomListSocketNotification(
        oldData,
        parsed.data,
        idRef.current ?? undefined
      );

      if (result.kind === "noop") return;
      if (result.kind === "invalidate") {
        queryClient.invalidateQueries({ queryKey: listKey });
        return;
      }
      queryClient.setQueryData(listKey, result.rooms);
    },
    [applyResetRoomUnreadCount, queryClient]
  );

  useSocketSubscription({
    topic,
    onMessage: receiveMessage,
    enabled: !!topic,
  });
}
