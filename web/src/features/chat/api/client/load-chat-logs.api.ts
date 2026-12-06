import { clientApiRequest, withResponseMapper } from "@/core/api/client";
import { chatHistoryTestControl } from "@/core/dev/chat-recovery-test/chat-history-test-control";
import { runChatHistoryTestRequest } from "@/core/dev/chat-recovery-test/run-chat-history-test-request";

import { chatLogCursorPageDtoSchema } from "./dto.schema";
import { CHAT_LOG_PAGE_SIZE } from "../../constants";
import { mapChatLogCursorPageDtoToDomain } from "../../lib/mappers";
import type { ChatLogCursorPage } from "../../types";

export const loadChatLogs = (
  roomId: string,
  beforeId: number | undefined,
  size: number = CHAT_LOG_PAGE_SIZE,
  signal?: AbortSignal
): Promise<ChatLogCursorPage> =>
  runChatHistoryTestRequest({
    enabled: process.env.NEXT_PUBLIC_SOCKET_TEST === "1",
    control: chatHistoryTestControl,
    ...(signal ? { signal } : {}),
    detail: { roomId, beforeId: beforeId ?? null, size },
    request: () => withResponseMapper({
      context: "loadChatLogs",
      fetchDto: () => {
        const qs = new URLSearchParams({ size: String(size) });
        if (beforeId !== undefined) {
          qs.set("beforeId", String(beforeId));
        }
        return clientApiRequest({
          url: `/api/chats/${roomId}/chatlog?${qs.toString()}`,
          method: "GET",
          ...(signal ? { signal } : {}),
          responseSchema: chatLogCursorPageDtoSchema,
        });
      },
      map: mapChatLogCursorPageDtoToDomain,
    }),
    successDetail: (page) => ({ roomId, messageCount: page.messages.length }),
  });
