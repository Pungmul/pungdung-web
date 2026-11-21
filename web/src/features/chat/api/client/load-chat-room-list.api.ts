import { clientApiRequest, withResponseMapper } from "@/core/api/client";

import { chatRoomListResponseEnvelopeSchema } from "./dto.schema";
import { sortChatRoomByDate } from "../../lib";
import { mapChatRoomListItemDtoToDomain } from "../../lib/mappers";
import type { ChatRoomListItem } from "../../types";

export const loadChatRoomList = (signal?: AbortSignal): Promise<ChatRoomListItem[]> =>
  withResponseMapper({
    context: "loadChatRoomList",
    fetchDto: () =>
      clientApiRequest({
        url: "/api/chats/roomlist",
        method: "GET",
        ...(signal ? { signal } : {}),
        responseSchema: chatRoomListResponseEnvelopeSchema,
      }),
    map: (dto) =>
      sortChatRoomByDate(dto.list.map(mapChatRoomListItemDtoToDomain)),
  });
