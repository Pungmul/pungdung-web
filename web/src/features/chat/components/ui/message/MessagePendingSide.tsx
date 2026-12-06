"use client";

import React from "react";

import { PaperAirplaneIcon, XMarkIcon } from "@heroicons/react/24/outline";

import type { PendingMessage } from "../../../types";

interface MessagePendingSideProps {
  variant: "text" | "image";
  message: PendingMessage;
  onRetry: (failed: PendingMessage) => void;
  onDeletePending: (message: PendingMessage) => void;
}

export function MessagePendingSide({
  variant,
  message,
  onRetry,
  onDeletePending,
}: MessagePendingSideProps) {
  if (variant === "text") {
    if (message.state === "pending") {
      return <div className="text-grey-300 text-[11px] lg:text-[12px]">전송중</div>;
    }

    return (
      <div className="flex flex-row gap-2">
        <button
          type="button"
          aria-label="메시지 다시 보내기"
          className="flex size-4 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
          onClick={() => {
            onRetry(message);
          }}
        >
          <PaperAirplaneIcon className="size-full text-[#ff6767]" />
        </button>
        <button
          type="button"
          aria-label="메시지 삭제"
          className="flex size-4 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
          onClick={() => {
            onDeletePending(message);
          }}
        >
          <XMarkIcon className="size-full text-[#ff6767]" />
        </button>
      </div>
    );
  }

  if (message.state === "pending") {
    return (
      <div className="flex flex-row gap-2">
        <span className="flex size-4 items-center justify-center">
          <PaperAirplaneIcon className="size-full text-[#ff6767]" />
        </span>
        <div className="text-grey-300 text-[11px] lg:text-[12px]">전송중</div>
      </div>
    );
  }

  return (
    <div className="flex flex-row items-center gap-2">
      {message.imageUnavailable && <span className="text-[11px] text-grey-500">사진을 다시 선택해 주세요</span>}
      {!message.imageUnavailable && <button
        type="button"
        aria-label="이미지 다시 보내기"
        className="flex size-4 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
        onClick={() => {
          void onRetry(message);
        }}
      >
        <PaperAirplaneIcon className="size-full text-[#ff6767]" />
      </button>}
      <button
        type="button"
        aria-label="메시지 삭제"
        className="flex size-4 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
        onClick={() => {
          onDeletePending(message);
        }}
      >
        <XMarkIcon className="size-full text-[#ff6767]" />
      </button>
    </div>
  );
}
