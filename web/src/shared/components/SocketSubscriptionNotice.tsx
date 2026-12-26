"use client";

import { useSocketConnectionState, useSocketManager, useSocketTopicsReady } from "@pungdung/worker-socket-bridge/react";

export function SocketSubscriptionNotice({
  topics,
  label,
  floating = false,
}: {
  topics: readonly string[];
  label: string;
  floating?: boolean;
}) {
  const socket = useSocketManager();
  const { phase, isConnected } = useSocketConnectionState();
  const { statuses } = useSocketTopicsReady(topics);
  const failed = statuses.some(({ status }) =>
    status === "error" || (phase === "failed" && status !== "subscribed")
  );
  if (!failed) return null;

  return (
    <div
      role="status"
      className={floating
        ? "absolute top-4 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-background px-4 py-2 text-sm shadow-up-sm"
        : "flex shrink-0 items-center justify-center gap-2 bg-grey-100 px-2 py-2 text-sm text-grey-800"}
    >
      {label} 연결에 실패했어요.
      <button
        type="button"
        className="font-medium underline"
        onClick={() => {
          const retry = isConnected ? socket.resyncTopics(topics) : socket.retryConnection();
          void retry.catch(() => {});
        }}
      >
        다시 시도
      </button>
    </div>
  );
}
