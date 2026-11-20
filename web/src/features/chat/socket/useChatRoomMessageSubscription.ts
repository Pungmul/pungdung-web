"use client";

import { useMemo } from "react";

import {
  useSocketTopicsReady,
} from "@pungdung/worker-socket-bridge/react";

export type UseChatRoomMessageSubscriptionParams = {
  roomId: string;
  isConnected: boolean;
};

export function useChatRoomMessageSubscription({
  roomId,
  isConnected,
}: UseChatRoomMessageSubscriptionParams) {
  const chatMessageTopic = useMemo(
    () => `/sub/chat/message/${roomId}`,
    [roomId]
  );
  const { isReady: isMessageTopicReady } = useSocketTopicsReady([
    chatMessageTopic,
  ]);
  const canSend = isConnected && isMessageTopicReady;

  return {
    canSend,
    isMessageTopicReady,
    chatMessageTopic,
  };
}
