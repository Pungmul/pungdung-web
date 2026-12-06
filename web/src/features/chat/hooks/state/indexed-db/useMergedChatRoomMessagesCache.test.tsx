import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useMergedChatRoomMessagesCache } from "./useMergedChatRoomMessagesCache";
import * as chatLib from "../../../lib";
import type { Message } from "../../../types";

const message: Message = {
  id: 42,
  senderUsername: "other",
  content: "수신 메시지",
  chatType: "TEXT",
  imageUrlList: null,
  chatRoomUUID: "room-1",
  createdAt: "2026-01-01T00:00:00Z",
};

afterEach(() => vi.restoreAllMocks());

it("화면에 반영된 소켓 메시지도 방의 IndexedDB 캐시에 저장한다", async () => {
  const save = vi.spyOn(chatLib, "setChatRoomMessagesCache").mockResolvedValue("key");
  const idbMessages: Message[] = [];
  const socketMessages = [message];
  renderHook(() => useMergedChatRoomMessagesCache({
    roomId: "room-1",
    username: "",
    hydrated: true,
    idbMessages,
    idbOldestCursor: null,
    roomData: undefined,
    infiniteData: undefined,
    socketMessages,
  }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({
    roomId: "room-1",
    messages: [message],
  })));
});
