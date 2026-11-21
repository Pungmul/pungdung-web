"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { User } from "@/features/user";

import { Spinner } from "@/shared/components";

import { CHAT_ROOM_Z_INDEX } from "../../../constants/ui.constants";
import { useSendMessageAction } from "../../../hooks/actions";
import {
  useChatRoomFetchOlderPageTrigger,
  useChatRoomMessageSources,
  useEntryReadSignRuntime,
  useEntryReadSnapshot,
  useHydrateReadReceiptStore,
  usePostEntryReadSign,
} from "../../../hooks/state";
import { useVirtualChatTimeline } from "../../../hooks/state/chat-room/useVirtualChatTimeline";
import {
  useChatRoomSocketMessages,
  useEntryNewMessagesDivider,
  useMessageList,
  useOutgoingMessageHandlers,
  usePendingMessages,
  usePendingSocketEchoRemoval,
  useResetPendingMessagesOnRoomChange,
} from "../../../hooks/view-model";
import { IMAGE_LAST_MESSAGE_PREVIEW } from "../../../lib/message/image-last-message-preview";
import { useChatRoomMessageSubscription } from "../../../socket";
import type { ReadSignFn } from "../../../socket/read-sign.types";
import type { ReadSignTimelineMessagesRef } from "../../../socket/useRoomReadSocket";
import type { Message, UserImageMap, UserNameMap } from "../../../types";
import { ChatSendForm } from "../message/ChatSendForm";
import { MessageList as ChatMessageList } from "../message/MessageList";
import { ScrollToLatestButton } from "../message/ScrollToLatestButton";

const noopSaveScrollPosition = () => {};

type ChatRoomTimelinePanelProps = {
  roomId: string;
  myInfo?: { username: string };
  readSign: ReadSignFn;
  isConnected: boolean;
  userList: User[];
  userImageMap: UserImageMap;
  userNameMap: UserNameMap;
  timelineMessagesRef?: ReadSignTimelineMessagesRef;
  holdRealtime?: boolean;
};

export function ChatRoomTimelinePanel({
  roomId,
  myInfo,
  readSign,
  isConnected,
  userList,
  userImageMap,
  userNameMap,
  timelineMessagesRef,
  holdRealtime = false,
}: ChatRoomTimelinePanelProps) {
  // --- entry read-sign runtime ---
  const { coordRef: entryReadSignCoordRef, gate: entryReadSignGate } =
    useEntryReadSignRuntime(roomId);

  // --- socket subscription: room message topic readiness ---
  const { canSend } = useChatRoomMessageSubscription({ roomId, isConnected });

  // --- message sources: cache, room query, infinite pagination ---
  const {
    cachedMessages,
    entryUnreadCountHint,
    chatRoomData,
    infiniteData,
    isRoomInfoReadyForEntrySnapshot,
    isInfiniteLoading,
    isEntryDataPending,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useChatRoomMessageSources({
    roomId,
    username: myInfo?.username ?? "",
  });

  // --- participants: current user in room ---
  const currentUser = useMemo(() => {
    const username = myInfo?.username ?? "";
    return {
      username,
      userId: username
        ? (userList.find((user) => user.username === username)?.userId ?? null)
        : null,
    };
  }, [myInfo?.username, userList]);
  useHydrateReadReceiptStore({
    roomId,
    chatRoomData,
    currentUserId: currentUser.userId,
  });

  // --- pending queue: local send state & socket-echo cleanup ---
  const pending = usePendingMessages();
  useResetPendingMessagesOnRoomChange(pending.setPendingMessages, roomId);
  const removePendingOnSocketEcho = usePendingSocketEchoRemoval({
    setPendingMessages: pending.setPendingMessages,
    senderUsername: currentUser.username,
  });

  // --- send wiring: pending primitives → outgoing command handlers ---
  const outgoingMessageHandlers = useOutgoingMessageHandlers({
    roomId,
    senderUsername: currentUser.username,
    enqueueText: pending.enqueueText,
    enqueueImage: pending.enqueueImage,
    requeueTextFailedAtEnd: pending.requeueTextFailedAtEnd,
    requeueImageFailedAtEnd: pending.requeueImageFailedAtEnd,
    removeById: pending.removeById,
    failById: pending.failById,
  });

  const previewRef = useRef<(message: Message) => void>(() => {});
  const [latestIncomingMessage, setLatestIncomingMessage] = useState<Message | null>(null);
  const onSocketMessage = useCallback((message: Message) => {
    removePendingOnSocketEcho(message);
    previewRef.current(message);
  }, [removePendingOnSocketEcho]);
  useLayoutEffect(() => setLatestIncomingMessage(null), [roomId]);

  // --- realtime socket buffer & render merge ---
  const socketMessages = useChatRoomSocketMessages({
    roomId,
    readSign,
    entryReadSignGate,
    onSocketEchoMessage: onSocketMessage,
    holdRealtime,
  });
  const messageList = useMessageList({
    cachedMessages,
    socketMessages: socketMessages.socketMessages,
    pendingMessages: pending.pendingMessages,
    ...(chatRoomData !== undefined ? { chatRoomData } : {}),
    ...(infiniteData !== undefined ? { infiniteData } : {}),
  });

  useLayoutEffect(() => {
    if (timelineMessagesRef) {
      timelineMessagesRef.current = messageList;
    }
  }, [messageList, timelineMessagesRef]);

  // --- entry unread: snapshot, post-entry readSign, gated send readSign ---
  const {
    entryLastReadMessageId,
    hadUnreadOnEntry,
    isEntrySnapshotCaptured,
  } = useEntryReadSnapshot(
    roomId,
    chatRoomData,
    currentUser.username || undefined,
    messageList,
    isRoomInfoReadyForEntrySnapshot && !isEntryDataPending,
    entryReadSignCoordRef,
    entryUnreadCountHint
  );
  usePostEntryReadSign({
    isEntrySnapshotCaptured,
    messageList,
    readSign,
    coordRef: entryReadSignCoordRef,
  });
  const newMessagesDividerIndex = useEntryNewMessagesDivider({
    messages: messageList,
    entryLastReadMessageId,
    hadUnreadOnEntry,
  });

  const blockMainArea =
    messageList.length === 0 && (isInfiniteLoading || !isConnected);

  const canAttemptEntryUnreadScroll =
    messageList.length > 0 &&
    !blockMainArea &&
    isEntrySnapshotCaptured &&
    !isEntryDataPending;

  const {
    scrollContainerRef,
    sendFormContainerRef,
    virtualizer,
    virtualItems,
    entryScrollSettled,
    scrollToLatest,
    showScrollToLatestButton,
    sendFormBottomOffsetPx,
  } = useVirtualChatTimeline({
    roomId,
    messages: messageList,
    hadUnreadOnEntry,
    newMessagesDividerIndex,
    canAttemptEntryUnreadScroll,
    isEntryDataPending,
  });

  previewRef.current = (message) => {
    const scroll = scrollContainerRef.current;
    if (
      !entryScrollSettled || !currentUser.username || !scroll ||
      message.senderUsername === currentUser.username ||
      (message.chatType !== "TEXT" && message.chatType !== "IMAGE") ||
      scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2
    ) return;
    setLatestIncomingMessage(message);
  };

  const handleTimelineScroll = useCallback(() => {
    const scroll = scrollContainerRef.current;
    if (scroll && scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2) {
      setLatestIncomingMessage(null);
    }
  }, [scrollContainerRef]);

  // --- user actions: send, retry, load older messages ---
  const {
    onSendMessage,
    onSendImage,
    onRetryTextFailed,
    onRetryImageFailed,
  } = useSendMessageAction({
    roomId,
    outgoingMessageHandlers,
    canSend,
    onMessageSent: () => scrollToLatest("afterLayout"),
  });

  const { onTrigger: fetchOlder } = useChatRoomFetchOlderPageTrigger({
    fetchNextPage,
    isFetchingNextPage,
    saveScrollPosition: noopSaveScrollPosition,
  });
  const onTrigger = useCallback(() => {
    if (entryScrollSettled && hasNextPage && !isFetchingNextPage) {
      fetchOlder();
    }
  }, [entryScrollSettled, fetchOlder, hasNextPage, isFetchingNextPage]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* timeline scroll area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleTimelineScroll}
        className="
          flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain
          [-webkit-overflow-scrolling:touch]
          [overflow-anchor:none]
        "
      >
        {blockMainArea ? (
          <div className="flex min-h-0 flex-1 items-center justify-center bg-background">
            <Spinner size={36} />
          </div>
        ) : (
          <div className="relative w-full flex-1 bg-background">
            {!entryScrollSettled && messageList.length > 0 ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <Spinner size={36} />
              </div>
            ) : null}
            <div
              className={!entryScrollSettled && messageList.length > 0 ? "invisible" : undefined}
              aria-hidden={!entryScrollSettled && messageList.length > 0 ? true : undefined}
            >
              <ChatMessageList
                roomId={roomId}
                messages={messageList}
                virtualizer={virtualizer}
                virtualItems={virtualItems}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                onLoadOlder={onTrigger}
                currentUsername={currentUser.username}
                currentUserId={currentUser.userId}
                initialReadList={chatRoomData?.userInitReadList}
                isEntryReadReady={
                  isRoomInfoReadyForEntrySnapshot &&
                  chatRoomData?.chatRoomInfo.chatRoomUUID === roomId
                }
                userList={userList}
                isGroup={chatRoomData?.chatRoomInfo.group ?? true}
                newMessagesDividerIndex={newMessagesDividerIndex}
                userImageMap={userImageMap}
                userNameMap={userNameMap}
                onRetryFailedText={onRetryTextFailed}
                onRetryFailedImage={onRetryImageFailed}
                onDeletePending={pending.dismiss}
              />
            </div>
          </div>
        )}
      </div>

      {/* scroll-to-latest & send form */}
      {!latestIncomingMessage && (
        <ScrollToLatestButton
          isVisible={showScrollToLatestButton}
          bottomPx={sendFormBottomOffsetPx}
          onClick={() => scrollToLatest("immediate")}
        />
      )}
      <div
        ref={sendFormContainerRef}
        className="relative shrink-0"
        style={{ zIndex: CHAT_ROOM_Z_INDEX.sendForm }}
      >
        {latestIncomingMessage && (
          <button
            type="button"
            className="absolute bottom-full left-3 right-3 mb-2 flex h-9 items-center gap-2 rounded-lg bg-[color-mix(in_srgb,var(--color-grey-100)_95%,transparent)] px-3 text-left text-[13px]"
            onClick={() => {
              setLatestIncomingMessage(null);
              scrollToLatest("immediate");
            }}
          >
            <span className="w-16 shrink-0 truncate text-grey-600">
              {userNameMap[latestIncomingMessage.senderUsername] ?? latestIncomingMessage.senderUsername}
            </span>
            <span className="min-w-0 flex-1 truncate text-grey-800">
              {latestIncomingMessage.chatType === "IMAGE" ? IMAGE_LAST_MESSAGE_PREVIEW : latestIncomingMessage.content}
            </span>
          </button>
        )}
        <ChatSendForm
          canSend={canSend}
          onSendMessage={onSendMessage}
          onSendImage={onSendImage}
        />
      </div>
    </div>
  );
}
