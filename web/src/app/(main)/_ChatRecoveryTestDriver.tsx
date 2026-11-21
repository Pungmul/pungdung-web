"use client";

import { useEffect } from "react";

import { installChatRecoveryTestDriver } from "@/core/dev/chat-recovery-test/install-chat-recovery-test-driver";

export function ChatRecoveryTestDriver() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SOCKET_TEST !== "1") return;
    return installChatRecoveryTestDriver();
  }, []);

  return null;
}
