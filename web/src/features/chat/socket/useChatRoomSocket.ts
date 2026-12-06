"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { useSocketSubscription } from "@pungdung/worker-socket-bridge/react";

import { ClientMapperError } from "@/core/api/client/client-mapper-error";
import {
  createSocketContractError,
  reportAppError,
} from "@/core/config/report-app-error";
import { recordChatRecoveryEvent } from "@/core/dev/chat-recovery-test/chat-recovery-trace";

import { normalizeSocketImageMessage } from "../services";
import { normalizeSocketTextMessage } from "../services";
import { isImageMessage, isTextMessage, type Message } from "../types";

import {
  stompAlarmEnvelopeSchema,
  stompTimelineSocketPayloadSchema,
} from "./socket-message.schema";
import { mapStompTimelineSocketPayloadToMessage } from "../lib/mappers";

/**
 * STOMP 구독 + 방 단위 소켓 버퍼 state를 **훅 내부**에서 관리합니다.
 *
 * `replaceSocketBuffer` — 방 전환 시 빈 배열, hydrate 결과 등 **전체 스냅샷** 덮어쓰기.
 * 실시간 수신은 내부에서만 append 됩니다.
 *
 * `onSocketMessageAppended` — append와 **같은 동기 스택**에서 호출됩니다.
 * pending 제거 등을 여기서 하면 `setSocketMessages`와 배치되어 한 커밋에 반영됩니다.
 */
export function useChatRoomSocket({
  roomId,
  onSocketMessageAppended,
  holdRealtime = false,
}: {
  roomId: string;
  onSocketMessageAppended?: (message: Message) => void;
  holdRealtime?: boolean;
}): {
  socketMessages: Message[];
  replaceSocketBuffer: (messages: readonly Message[]) => void;
  isBufferFlushed: boolean;
} {
  const [socketMessages, setSocketMessages] = useState<Message[]>([]);
  const [isBufferFlushed, setIsBufferFlushed] = useState(!holdRealtime);
  const heldMessagesRef = useRef<Message[]>([]);
  const holdRealtimeRef = useRef(holdRealtime);
  const roomIdRef = useRef(roomId);
  holdRealtimeRef.current = holdRealtime;
  roomIdRef.current = roomId;

  const replaceSocketBuffer = useCallback((messages: readonly Message[]) => {
    heldMessagesRef.current = [];
    setSocketMessages([...messages]);
  }, []);

  const publishMessage = useCallback(
    (chatMessage: Message) => {
      onSocketMessageAppended?.(chatMessage);
      setSocketMessages((prev) => [...prev, chatMessage]);
    },
    [onSocketMessageAppended]
  );

  const append = useCallback(
    (chatMessage: Message) => {
      if (holdRealtimeRef.current) {
        heldMessagesRef.current.push(chatMessage);
        recordChatRecoveryEvent({
          kind: "buffer.hold",
          detail: { roomId: roomIdRef.current, heldCount: heldMessagesRef.current.length },
        });
        return;
      }
      publishMessage(chatMessage);
    },
    [publishMessage]
  );

  useLayoutEffect(() => {
    if (holdRealtime) {
      setIsBufferFlushed(false);
      return;
    }
    const heldMessages = heldMessagesRef.current.splice(0);
    if (heldMessages.length > 0) {
      recordChatRecoveryEvent({
        kind: "buffer.apply",
        detail: { roomId: roomIdRef.current, count: heldMessages.length },
      });
    }
    heldMessages.forEach((message) => {
      publishMessage(message);
    });
    setIsBufferFlushed(true);
  }, [holdRealtime, publishMessage]);

  const onSocketTypedMessage = useCallback(
    (message: Message) => {
      if (isTextMessage(message)) {
        append(normalizeSocketTextMessage(message));
        return;
      }
      if (isImageMessage(message)) {
        append(normalizeSocketImageMessage(message));
        return;
      }
      append(message);
    },
    [append]
  );

  const handleAlarmPayload = useCallback((raw: unknown) => {
    stompAlarmEnvelopeSchema.safeParse(raw);
  }, []);

  const handleMessagePayload = useCallback(
    (raw: unknown) => {
      const parsed = stompTimelineSocketPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        reportAppError(createSocketContractError(parsed.error.issues), {
          boundary: "api",
          feature: "chat",
          endpoint: `/sub/chat/message/${roomId}`,
        });
        return;
      }

      try {
        onSocketTypedMessage(
          mapStompTimelineSocketPayloadToMessage(parsed.data)
        );
      } catch (error) {
        const mapperError =
          error instanceof ClientMapperError
            ? error
            : new ClientMapperError({
                message: "소켓 응답을 앱 모델로 변환하는 데 실패했습니다.",
                context: `/sub/chat/message/${roomId}`,
                cause: error,
              });
        reportAppError(mapperError, {
          boundary: "api",
          feature: "chat",
          endpoint: `/sub/chat/message/${roomId}`,
        });
        throw mapperError;
      }
    },
    [onSocketTypedMessage, roomId]
  );

  useSocketSubscription({
    topic: `/sub/chat/alarm/${roomId}`,
    onMessage: handleAlarmPayload,
    enabled: !!roomId,
  });
  useSocketSubscription({
    topic: `/sub/chat/message/${roomId}`,
    onMessage: handleMessagePayload,
    enabled: !!roomId,
  });

  return {
    socketMessages,
    replaceSocketBuffer,
    isBufferFlushed,
  };
}
