import type { User } from "@/features/user";

import type { ReadReceiptDisplayContext } from "../../../../services";
import type { Message, PendingMessage } from "../../../../types";

type UserImageMap = Record<string, string | null>;
type UserNameMap = Record<string, string | null>;

export type MessageListItemProps = {
  message: Message | PendingMessage;
  prevMessage: (Message | PendingMessage) | undefined;
  nextMessage: (Message | PendingMessage) | undefined;
  currentUsername: string;
  isGroup: boolean;
  readReceiptDisplayContext: ReadReceiptDisplayContext;
  isLatestMessageFromOpponent: boolean;
  userByUsername: ReadonlyMap<string, User>;
  userImageMap: UserImageMap;
  userNameMap: UserNameMap;
  onReadReceiptSlotClick: (messageId: number) => void;
  onSenderProfileClick: (user: User) => void;
  onDateClick: (dateKey: string) => void;
  onRetryFailedText: (failed: PendingMessage) => void;
  onRetryFailedImage: (failed: PendingMessage) => void;
  onDeletePending: (message: PendingMessage) => void;
};
