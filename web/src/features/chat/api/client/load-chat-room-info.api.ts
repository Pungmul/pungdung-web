import { clientApiRequest, withResponseMapper } from "@/core/api/client";

import { chatRoomDtoSchema } from "./dto.schema";
import {
  mapChatRoomDtoToDomain,
} from "../../lib/mappers";
import type { ChatRoom } from "../../types";

export const loadChatRoomInfo = (roomId: string, signal?: AbortSignal): Promise<ChatRoom> =>
  withResponseMapper({
    context: "loadChatRoomInfo",
    fetchDto: () =>
      clientApiRequest({
        url: `/api/chats/${roomId}/info`,
        method: "GET",
        ...(signal ? { signal } : {}),
        responseSchema: chatRoomDtoSchema,
      }),
    map: mapChatRoomDtoToDomain,
  });
