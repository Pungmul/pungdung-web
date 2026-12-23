import { useRef } from "react";

import { QueryClientProvider } from "@tanstack/react-query";

import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { makeQueryClient } from "@/core/config/queryClient";

import { myPageQueries } from "@/features/my-page";

import { ChatRoomTimelinePanel } from "./ChatRoomTimelinePanel";
import * as chatApi from "../../../api";
import { useChatRoomForegroundReconciliation } from "../../../hooks/actions/chat-room/useChatRoomForegroundReconciliation";
import { chatQueries } from "../../../queries";
import { useRoomReadSocket } from "../../../socket/useRoomReadSocket";
import type { ChatRoomListItem, Message } from "../../../types";

import { authQueries } from "@/features/auth/queries";

const socket = vi.hoisted(() => ({ publish: vi.fn(), ready: true }));
vi.mock("@pungdung/worker-socket-bridge/react", async (original) => ({
  ...await original<typeof import("@pungdung/worker-socket-bridge/react")>(),
  useSocketManagerOptional: () => socket,
  useSocketConnection: () => true,
  useSocketTopicsReady: () => ({ isReady: socket.ready }),
}));
vi.mock("../message/ChatSendForm", () => ({ ChatSendForm: () => null }));
vi.mock("../message/MessageList", () => ({ MessageList: () => null }));

const roomId = "room-1";
const info = { chatRoomUUID: roomId, roomName: "방", profileImageUrl: null, group: false, type: "NORMAL", relatedId: null } as const;
const room: ChatRoomListItem = {
  ...info, isMuted: false, lastMessageTime: null, lastMessageContent: null, unreadCount: 1,
  senderId: null, senderName: null, receiverId: null, receiverName: null,
  chatRoomMemberIds: [], chatRoomMemberNames: [],
};

function Room() {
  const readBlockedRef = useRef(true);
  const timelineMessagesRef = useRef<Message[]>([]);
  const { readSign, isConnected } = useRoomReadSocket(roomId, { readBlockedRef, timelineMessagesRef });
  const recovery = useChatRoomForegroundReconciliation({
    roomId, readSign, isConnected, readBlockedRef, timelineMessagesRef, isMessageTopicReady: socket.ready,
  });
  return (
    <ChatRoomTimelinePanel
      roomId={roomId} myInfo={{ username: "me" }} userList={[]} userImageMap={{}} userNameMap={{}}
      readSign={readSign} isConnected={isConnected} readBlockedRef={readBlockedRef}
      timelineMessagesRef={timelineMessagesRef} {...recovery}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  socket.publish.mockReset();
  socket.ready = true;
});

it("읽음 전송 중 백그라운드로 가면 재구독과 내역 복원 후 최신 메시지까지 읽고 목록을 갱신한다", async () => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const client = makeQueryClient();
  client.setQueryData([...authQueries.token().queryKey], { accessToken: "test" });
  client.setQueryData([...myPageQueries.info().queryKey], { username: "me" });
  const listKey = chatQueries.roomList().queryKey;
  vi.spyOn(chatApi, "loadChatRoomList").mockResolvedValue([room]);
  vi.spyOn(chatApi, "loadChatRoomInfo").mockResolvedValue({
    chatRoomInfo: info, userInfoList: [], userInitReadList: [],
    messageList: { list: [], hasMore: false, nextCursor: null },
  });
  const page = (id: number) => ({
    messages: [{
      id, chatRoomUUID: roomId, senderUsername: "other", chatType: "TEXT" as const,
      content: "메시지 " + id, imageUrlList: null, createdAt: new Date(id * 1000).toISOString(),
    }],
    hasMore: false, nextCursor: null,
  });
  const logs = vi.spyOn(chatApi, "loadChatLogs").mockResolvedValue(page(10));
  let finishRead!: () => void;
  socket.publish.mockImplementationOnce(() => new Promise<void>((resolve) => { finishRead = resolve; }));
  const { rerender } = render(<Room />, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  await waitFor(() => expect(socket.publish).toHaveBeenCalledWith("/pub/chat/read/room-1", {
    chatRoomUUID: roomId, lastReadMessageId: 10,
  }));
  act(() => {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
  });
  client.setQueryData(listKey, [room]);
  await act(async () => { finishRead(); });
  logs.mockClear();
  act(() => {
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(logs).not.toHaveBeenCalled();
  expect(client.getQueryData(listKey)?.[0]?.unreadCount).toBe(1);

  socket.ready = false;
  rerender(<Room />);
  let finishLogs!: (value: ReturnType<typeof page>) => void;
  logs.mockImplementationOnce(() => new Promise((resolve) => { finishLogs = resolve; }));
  socket.ready = true;
  rerender(<Room />);
  await waitFor(() => expect(logs).toHaveBeenCalledOnce());
  expect(socket.publish).toHaveBeenCalledOnce();
  expect(client.getQueryData(listKey)?.[0]?.unreadCount).toBe(1);

  await act(async () => { finishLogs(page(11)); });
  await waitFor(() => expect(socket.publish).toHaveBeenLastCalledWith("/pub/chat/read/room-1", {
    chatRoomUUID: roomId, lastReadMessageId: 11,
  }));
  expect(socket.publish).toHaveBeenCalledTimes(2);
  expect(client.getQueryData(listKey)?.[0]).toMatchObject({ unreadCount: 0, lastMessageContent: "메시지 11" });
});
