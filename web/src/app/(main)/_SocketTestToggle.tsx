"use client";

import { useState } from "react";

import { getSocketManager } from "@/core/config/socket/socketManager";
import { socketTestControl } from "@/core/config/socket/socketTestControl";
import { recordChatRecoveryEvent } from "@/core/dev/chat-recovery-test/chat-recovery-trace";

import { FloatingButton } from "@/shared/components/ui/FloatingButton";

export function SocketTestToggle() {
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);

  if (process.env.NEXT_PUBLIC_SOCKET_TEST !== "1") return null;

  async function toggle() {
    if (busy) return;
    const next = !blocked;
    setBusy(true);
    socketTestControl.setBlocked(next);
    setBlocked(next);
    try {
      if (!next) {
        const socket = getSocketManager();
        recordChatRecoveryEvent({ kind: "socket.retry", detail: { stage: "start", isConnected: socket.getConnectionStatus() } });
        await socket.retryConnection();
        recordChatRecoveryEvent({ kind: "socket.retry", detail: { stage: "success", isConnected: socket.getConnectionStatus() } });
      }
    } catch {
      recordChatRecoveryEvent({ kind: "socket.retry", detail: { stage: "failure", isConnected: getSocketManager().getConnectionStatus() } });
      // 연결 실패는 기존 소켓 상태와 토스트에서 표시한다.
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed z-50 left-4 bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))]">
      <FloatingButton
        ariaLabel={blocked ? "테스트 소켓 연결 허용" : "테스트 소켓 차단"}
        className={
          blocked
            ? "w-auto min-w-9 px-2 bg-red-500"
            : "w-auto min-w-9 px-2 bg-blue-300"
        }
        innerElement={
          <span className="text-[10px] font-semibold text-white">
            {busy ? "처리 중" : blocked ? "소켓 차단" : "소켓 허용"}
          </span>
        }
        onClick={() => void toggle()}
      />
    </div>
  );
}
