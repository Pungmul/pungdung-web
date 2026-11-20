"use client";

import type { ReactNode } from "react";

import { CHAT_MESSAGE_ITEM_DATA_ATTR } from "../../../constants/ui.constants";

type MessageItemProps = {
  children: ReactNode;
  className?: string | undefined;
};

export function MessageItem({ children, className }: MessageItemProps) {
  return (
    <li {...{ [CHAT_MESSAGE_ITEM_DATA_ATTR]: true }} className={className}>
      {children}
    </li>
  );
}
