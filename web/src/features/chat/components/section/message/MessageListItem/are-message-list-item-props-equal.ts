import type { MessageListItemProps } from "./types";
import { readReceiptAvatarUserIdsKey } from "../../../../lib/message/read-receipt-avatar-key";
import { getReadReceiptAvatarsForMessage, shouldShowDirectReadLabel } from "../../../../services";
import type { ReadReceiptAvatar } from "../../../../types/read-receipt.types";

const EMPTY_READ_RECEIPT_AVATARS: readonly ReadReceiptAvatar[] = Object.freeze([]);

export function areMessageListItemPropsEqual(
  prev: MessageListItemProps,
  next: MessageListItemProps
): boolean {
  const prevNumericMessageId =
    typeof prev.message.id === "number" ? prev.message.id : null;
  const nextNumericMessageId =
    typeof next.message.id === "number" ? next.message.id : null;
  const prevIsMyMessage = prev.message.senderUsername === prev.currentUsername;
  const nextIsMyMessage = next.message.senderUsername === next.currentUsername;
  const prevShowDirectReadLabel =
    prevNumericMessageId !== null &&
    shouldShowDirectReadLabel({
      context: prev.readReceiptDisplayContext,
      messageId: prevNumericMessageId,
      isMyMessage: prevIsMyMessage,
      isLatestMessageFromOpponent: prev.isLatestMessageFromOpponent,
    });
  const nextShowDirectReadLabel =
    nextNumericMessageId !== null &&
    shouldShowDirectReadLabel({
      context: next.readReceiptDisplayContext,
      messageId: nextNumericMessageId,
      isMyMessage: nextIsMyMessage,
      isLatestMessageFromOpponent: next.isLatestMessageFromOpponent,
    });
  const prevReadReceiptAvatars =
    prev.isGroup && prevNumericMessageId !== null
      ? getReadReceiptAvatarsForMessage(
          prev.readReceiptDisplayContext,
          prevNumericMessageId,
          prev.message.senderUsername
        )
      : EMPTY_READ_RECEIPT_AVATARS;
  const nextReadReceiptAvatars =
    next.isGroup && nextNumericMessageId !== null
      ? getReadReceiptAvatarsForMessage(
          next.readReceiptDisplayContext,
          nextNumericMessageId,
          next.message.senderUsername
        )
      : EMPTY_READ_RECEIPT_AVATARS;
  const prevReadReceiptKey = readReceiptAvatarUserIdsKey(prevReadReceiptAvatars);
  const nextReadReceiptKey = readReceiptAvatarUserIdsKey(nextReadReceiptAvatars);

  return (
    prev.message.id === next.message.id &&
    prev.message.senderUsername === next.message.senderUsername &&
    prev.message.chatType === next.message.chatType &&
    prev.message.createdAt === next.message.createdAt &&
    prev.message.content === next.message.content &&
    ("state" in prev.message ? prev.message.state : undefined) ===
      ("state" in next.message ? next.message.state : undefined) &&
    ("imageUnavailable" in prev.message ? prev.message.imageUnavailable : undefined) ===
      ("imageUnavailable" in next.message ? next.message.imageUnavailable : undefined) &&
    prev.message.imageUrlList === next.message.imageUrlList &&
    prev.prevMessage?.id === next.prevMessage?.id &&
    prev.prevMessage?.createdAt === next.prevMessage?.createdAt &&
    prev.prevMessage?.senderUsername === next.prevMessage?.senderUsername &&
    prev.nextMessage?.id === next.nextMessage?.id &&
    prev.nextMessage?.createdAt === next.nextMessage?.createdAt &&
    prev.nextMessage?.senderUsername === next.nextMessage?.senderUsername &&
    prev.currentUsername === next.currentUsername &&
    prev.isGroup === next.isGroup &&
    prev.isLatestMessageFromOpponent === next.isLatestMessageFromOpponent &&
    prevShowDirectReadLabel === nextShowDirectReadLabel &&
    prevReadReceiptKey === nextReadReceiptKey &&
    prev.userByUsername === next.userByUsername &&
    prev.userImageMap === next.userImageMap &&
    prev.userNameMap === next.userNameMap &&
    prev.onReadReceiptSlotClick === next.onReadReceiptSlotClick &&
    prev.onSenderProfileClick === next.onSenderProfileClick &&
    prev.onDateClick === next.onDateClick &&
    prev.onRetryFailedText === next.onRetryFailedText &&
    prev.onRetryFailedImage === next.onRetryFailedImage &&
    prev.onDeletePending === next.onDeletePending
  );
}
