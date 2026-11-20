"use client";

import React, { useCallback } from "react";

import { areMessageListItemPropsEqual } from "./are-message-list-item-props-equal";
import { deriveMessageItemLayout } from "./derive-message-item-layout";
import type { MessageListItemProps } from "./types";
import { CHAT_MESSAGE_ITEM_DATA_ATTR } from "../../../../constants/ui.constants";
import { formatJoinLogMessage } from "../../../../lib/message/format-join-log-message";
import {
  getReadReceiptAvatarsForMessage,
  shouldShowDirectReadLabel,
} from "../../../../services";
import { isPendingMessage } from "../../../../types/guards/message-item.guards";
import type { ReadReceiptAvatar } from "../../../../types/read-receipt.types";
import { ChatLogMessage } from "../../../ui/message/ChatLogMessage";
import { ChatMessage } from "../../../ui/message/ChatMessage";
import { ImageMessage } from "../../../ui/message/ImageMessage";
import { MessagePendingSide } from "../../../ui/message/MessagePendingSide";
import { MessageSideContent } from "../../../ui/message/MessageSideContent";
import { MessageGroupReadReceiptSlot } from "../../../ui/read-receipt/MessageGroupReadReceiptSlot";
import DateItem from "../DateItem";

function MessageItem({ children, className }: { children: React.ReactNode; className?: string | undefined }) {
  return <li {...{ [CHAT_MESSAGE_ITEM_DATA_ATTR]: true }} className={className}>{children}</li>;
}

const EMPTY_READ_RECEIPT_AVATARS: readonly ReadReceiptAvatar[] = Object.freeze([]);

function MessageListItemComponent({
  message,
  prevMessage,
  nextMessage,
  currentUsername,
  isGroup,
  readReceiptDisplayContext,
  isLatestMessageFromOpponent,
  userByUsername,
  userImageMap,
  userNameMap,
  onReadReceiptSlotClick,
  onSenderProfileClick,
  onDateClick,
  onRetryFailedText,
  onRetryFailedImage,
  onDeletePending,
}: MessageListItemProps) {
  const isMyMessage = message.senderUsername === currentUsername;
  const numericMessageId = typeof message.id === "number" ? message.id : null;
  const showDirectReadLabel =
    numericMessageId !== null &&
    shouldShowDirectReadLabel({
      context: readReceiptDisplayContext,
      messageId: numericMessageId,
      isMyMessage,
      isLatestMessageFromOpponent,
    });
  const readReceiptAvatars =
    isGroup && numericMessageId !== null
      ? getReadReceiptAvatarsForMessage(
          readReceiptDisplayContext,
          numericMessageId,
          message.senderUsername
        )
      : EMPTY_READ_RECEIPT_AVATARS;
  const senderUser = userByUsername.get(message.senderUsername);
  const handleReadReceiptSlotClick = useCallback(() => {
    if (numericMessageId === null) {
      return;
    }
    onReadReceiptSlotClick(numericMessageId);
  }, [numericMessageId, onReadReceiptSlotClick]);
  const handleSenderProfileClick = useCallback(() => {
    if (!senderUser) {
      return;
    }
    onSenderProfileClick(senderUser);
  }, [onSenderProfileClick, senderUser]);

  const layout = deriveMessageItemLayout({
    message,
    prevMessage,
    nextMessage,
    currentUserId: currentUsername,
    isGroup,
    readReceiptAvatars,
    onSenderProfileClick: senderUser && !isMyMessage ? handleSenderProfileClick : undefined,
  });
  const pending = isPendingMessage(message);
  const senderDisplayName = userNameMap[message.senderUsername] ?? "";
  const profile = {
    isUser: pending || layout.isUser,
    userImageUrl: pending ? null : userImageMap[message.senderUsername] ?? null,
    senderUsername: pending ? "" : senderDisplayName,
    ...(layout.senderProfileClickHandler && !pending
      ? { onProfileClick: layout.senderProfileClickHandler }
      : {}),
  };
  const sideContent = pending && (message.chatType === "TEXT" || message.chatType === "IMAGE") ? (
    <MessagePendingSide
      variant={message.chatType === "TEXT" ? "text" : "image"}
      message={message}
      onRetryFailedText={onRetryFailedText}
      onRetryFailedImage={onRetryFailedImage}
      onDeletePending={onDeletePending}
    />
  ) : (
    <MessageSideContent layout={layout} showDirectReadLabel={showDirectReadLabel} messageCreatedAt={message.createdAt} />
  );
  const readers = !pending ? (
    <MessageGroupReadReceiptSlot
      isGroupChat={isGroup}
      layout={layout}
      readReceiptAvatars={readReceiptAvatars}
      onReadReceiptSlotClick={readReceiptAvatars.length > 0 ? handleReadReceiptSlotClick : undefined}
    />
  ) : null;
  const date = !layout.isSameDate ? (
    <DateItem date={layout.displayDate} onClick={() => onDateClick(layout.dateKey)} />
  ) : null;

  if (message.chatType === "JOIN" || message.chatType === "LEAVE") {
    const content = message.chatType === "JOIN"
      ? formatJoinLogMessage(message.content, senderDisplayName)
      : message.content ?? "";
    return <>{date}<MessageItem><ChatLogMessage>{content}</ChatLogMessage></MessageItem></>;
  }

  return (
    <>
      {date}
      <MessageItem className={pending ? (message.chatType === "TEXT" ? "flex flex-col gap-2" : undefined) : "flex flex-col gap-[0.2rem]"}>
        {message.chatType === "TEXT" ? (
          <ChatMessage
            message={message.content}
            {...profile}
            isProfileRevealed={!layout.isSameTimeBefore}
            sideContent={sideContent}
          />
        ) : (
          <ImageMessage
            imageList={message.imageUrlList}
            {...profile}
            isProfileRevealed={pending ? false : !layout.isSameTimeBefore}
            sideContent={sideContent}
          />
        )}
        {readers}
      </MessageItem>
    </>
  );
}

export const MessageListItem = React.memo(
  MessageListItemComponent,
  areMessageListItemPropsEqual
);
