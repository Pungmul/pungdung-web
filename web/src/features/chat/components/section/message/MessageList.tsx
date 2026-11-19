"use client";
import React, { useCallback, useMemo, useState } from "react";

import type { VirtualItem, Virtualizer } from "@tanstack/react-virtual";

import type { User } from "@/features/user";

import { Spinner } from "@/shared/components";

import DateItem from "./DateItem";
import { MessageListItem } from "./MessageListItem";
import { OlderMessagesLoader } from "./OlderMessagesLoader";
import { CHAT_ROOM_Z_INDEX } from "../../../constants/ui.constants";
import { useChatMemberProfileClick } from "../../../hooks/actions";
import { getMessageDateKey, getMessageDisplayDate, isSameMessageDate } from "../../../lib/message/message-date";
import {
  buildReadReceiptDisplayContext,
  getReadReceiptAvatarsForMessage,
  resolveReadReceiptUsersFromUserList,
  snapshotToUserInitReadList,
} from "../../../services";
import {
  EMPTY_OTHER_PARTICIPANT_READ_SNAPSHOT,
  useReadReceiptStore,
} from "../../../store";
import type { Message, PendingMessage, UserLastReadMessageId } from "../../../types";
import { ReadReceiptReadersModal } from "../../overlay/read-receipt/ReadReceiptReadersModal";
import { NewMessagesDivider } from "../../ui/message/NewMessagesDivider";
import { AnimateDirectReadContext } from "../../ui/read-receipt/DirectReadLabel";

interface UserImageMap {
  [key: string]: string | null;
}

interface UserNameMap {
  [key: string]: string | null;
}

interface MessageListProps {
  roomId: string;
  messages: (Message | PendingMessage)[];
  virtualizer: Virtualizer<HTMLDivElement, HTMLLIElement>;
  virtualItems: VirtualItem[];
  hasNextPage: boolean | undefined;
  isFetchingNextPage: boolean;
  onLoadOlder: () => void;
  currentUsername: string;
  currentUserId: number | null;
  initialReadList: readonly UserLastReadMessageId[] | undefined;
  isEntryReadReady: boolean;
  userList: readonly User[];
  isGroup: boolean;
  newMessagesDividerIndex: number | null;
  userImageMap: UserImageMap;
  userNameMap: UserNameMap;
  onRetryFailedText: (failed: PendingMessage) => void;
  onRetryFailedImage: (failed: PendingMessage) => void;
  onDeletePending: (message: PendingMessage) => void;
}

const MessageListComponent: React.FC<MessageListProps> = ({
  roomId,
  messages,
  virtualizer,
  virtualItems,
  hasNextPage,
  isFetchingNextPage,
  onLoadOlder,
  currentUsername,
  currentUserId,
  initialReadList,
  isEntryReadReady,
  userList,
  isGroup,
  newMessagesDividerIndex,
  userImageMap,
  userNameMap,
  onRetryFailedText,
  onRetryFailedImage,
  onDeletePending,
}) => {
  const [entryRead, setEntryRead] = useState<{
    roomId: string;
    messageId: number | null;
  } | null>(null);
  if (
    isEntryReadReady &&
    currentUserId !== null &&
    initialReadList &&
    entryRead?.roomId !== roomId
  ) {
    setEntryRead({
      roomId,
      messageId:
        initialReadList.find((read) => read.userId !== currentUserId)
          ?.lastReadMessageId ?? null,
    });
  }
  const [readReceiptModalReaders, setReadReceiptModalReaders] = useState<
    User[] | null
  >(null);
  const { openChatMemberProfile } = useChatMemberProfileClick();

  const isLatestMessageFromOpponent = useMemo(() => {
    const latestMessage = messages.at(-1);
    return (
      latestMessage !== undefined &&
      latestMessage.senderUsername !== currentUsername
    );
  }, [messages, currentUsername]);

  const userByUsername = useMemo(
    () => new Map(userList.map((user) => [user.username, user])),
    [userList]
  );
  const roomSnapshot = useReadReceiptStore(
    (state) => state.byRoomId[roomId] ?? EMPTY_OTHER_PARTICIPANT_READ_SNAPSHOT
  );
  const readReceiptDisplayContext = useMemo(
    () =>
      buildReadReceiptDisplayContext({
        userInitReadList: snapshotToUserInitReadList(roomSnapshot),
        userList,
        currentUserId,
        isGroup,
      }),
    [currentUserId, isGroup, roomSnapshot, userList]
  );
  const senderUsernameByMessageId = useMemo(
    () =>
      new Map(
        messages
          .filter((message) => typeof message.id === "number")
          .map((message) => [message.id, message.senderUsername])
      ),
    [messages]
  );

  const handleDateClick = useCallback((dateKey: string) => {
    const index = messages.findIndex((message) => getMessageDateKey(message) === dateKey);
    if (index >= 0) virtualizer.scrollToIndex(index, { align: "start" });
  }, [messages, virtualizer]);
  const handleDateRef = useCallback(() => {}, []);

  const handleReadReceiptSlotClick = useCallback(
    (messageId: number) => {
      const senderUsername = senderUsernameByMessageId.get(messageId);
      const avatars = getReadReceiptAvatarsForMessage(
        readReceiptDisplayContext,
        messageId,
        senderUsername
      );
      const readers = resolveReadReceiptUsersFromUserList(avatars, userList);
      if (readers.length === 0) {
        return;
      }

      setReadReceiptModalReaders(readers);
    },
    [readReceiptDisplayContext, senderUsernameByMessageId, userList]
  );

  const handleCloseReadReceiptModal = useCallback(() => {
    setReadReceiptModalReaders(null);
  }, []);

  const handleReadReceiptMemberProfileClick = useCallback(
    async (user: User) => {
      setReadReceiptModalReaders(null);
      await openChatMemberProfile(user);
    },
    [openChatMemberProfile]
  );

  const handleSenderProfileClick = useCallback(
    (user: User) => {
      void openChatMemberProfile(user);
    },
    [openChatMemberProfile]
  );

  const bottomOffset = Math.max(0, (virtualizer.scrollRect?.height ?? 0) - virtualizer.getTotalSize());
  const visibleItem = virtualItems.find((item) => item.end + bottomOffset > (virtualizer.scrollOffset ?? 0));
  const visibleMessage = visibleItem ? messages[visibleItem.index] : undefined;
  const previousMessage = visibleItem ? messages[visibleItem.index - 1] : undefined;
  const showStickyDate = Boolean(
    virtualizer.isScrolling && visibleMessage && visibleItem &&
    (isSameMessageDate(visibleMessage, previousMessage) || visibleItem.start + bottomOffset + 24 < (virtualizer.scrollOffset ?? 0))
  );

  return (
    <>
      {isFetchingNextPage ? (
        <div className="pointer-events-none sticky top-0 z-10 flex h-0 justify-center">
          <div className="rounded-full bg-background p-2"><Spinner size={36} /></div>
        </div>
      ) : null}
      {showStickyDate && visibleMessage ? (
        <ul className="sticky top-0 m-0 h-0 list-none p-0" style={{ zIndex: CHAT_ROOM_Z_INDEX.stickyDate }}>
          <DateItem date={getMessageDisplayDate(visibleMessage)} onClick={() => handleDateClick(getMessageDateKey(visibleMessage))} />
        </ul>
      ) : null}
      <ul
        className="relative m-0 list-none p-0"
        style={{ height: Math.max(virtualizer.getTotalSize(), virtualizer.scrollRect?.height ?? 0) }}
      >
        {virtualItems.map((virtualItem) => {
          const index = virtualItem.index;
          const message = messages[index];
          return (
            <li
              key={virtualItem.key}
              data-index={virtualItem.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full px-[16px]"
              style={{ transform: `translateY(${virtualItem.start + bottomOffset}px)` }}
            >
              {message ? (
                <ul className="m-0 list-none p-0">
                  {index === 0 ? (
                    <li><OlderMessagesLoader hasNextPage={hasNextPage} isFetchingNextPage={false} onTrigger={onLoadOlder} /></li>
                  ) : null}
                  {newMessagesDividerIndex === index ? <NewMessagesDivider /> : null}
                  <AnimateDirectReadContext.Provider value={entryRead?.roomId === roomId && message.id !== entryRead.messageId}>
                    <MessageListItem
                      message={message}
                      prevMessage={messages[index - 1]}
                      nextMessage={messages[index + 1]}
                      currentUsername={currentUsername}
                      isLatestMessageFromOpponent={isLatestMessageFromOpponent}
                      isGroupChat={isGroup}
                      readReceiptDisplayContext={readReceiptDisplayContext}
                      userByUsername={userByUsername}
                      userImageMap={userImageMap}
                      userNameMap={userNameMap}
                      onReadReceiptSlotClick={handleReadReceiptSlotClick}
                      onSenderProfileClick={handleSenderProfileClick}
                      onDateClick={handleDateClick}
                      onDateRef={handleDateRef}
                      onRetryFailedText={onRetryFailedText}
                      onRetryFailedImage={onRetryFailedImage}
                      onDeletePending={onDeletePending}
                    />
                  </AnimateDirectReadContext.Provider>
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ReadReceiptReadersModal
        isOpen={readReceiptModalReaders !== null}
        readers={readReceiptModalReaders ?? []}
        currentUsername={currentUsername}
        onClose={handleCloseReadReceiptModal}
        onMemberProfileClick={handleReadReceiptMemberProfileClick}
      />
    </>
  );
};

export const MessageList = React.memo(MessageListComponent);
