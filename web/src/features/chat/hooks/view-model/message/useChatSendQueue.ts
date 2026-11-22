"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { chatSendQueue } from "../../../services/message/chat-send-queue";
import type { Message, PendingMessage } from "../../../types";

const empty: PendingMessage[] = [];

export function useChatSendQueue({ roomId, username, ready, failed, snapshotCycle }: {
  roomId: string;
  username: string;
  ready: boolean;
  failed: boolean;
  snapshotCycle: number;
}) {
  const subscribe = useCallback((listener: () => void) => chatSendQueue.subscribe(username, roomId, listener), [roomId, username]);
  const getSnapshot = useCallback(() => chatSendQueue.snapshot(username, roomId), [roomId, username]);
  const pendingMessages = useSyncExternalStore(subscribe, getSnapshot, () => empty);

  useEffect(() => {
    void chatSendQueue.enter(username, roomId);
    return () => chatSendQueue.leave(username, roomId);
  }, [roomId, username]);

  useEffect(() => {
    const refresh = () => chatSendQueue.refreshMonitoring(username, roomId);
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [roomId, username]);

  // 복구 주기가 완료되면 준비 값이 같아도 큐에 다시 적용한다.
  useEffect(() => {
    chatSendQueue.setReady(username, roomId, ready && !!username, failed);
    return () => chatSendQueue.setReady(username, roomId, false, failed);
  }, [roomId, username, ready, failed, snapshotCycle]);

  return {
    pendingMessages,
    sendText: useCallback(async (text: string) => { chatSendQueue.text(username, roomId, text); }, [roomId, username]),
    sendImage: useCallback(async (files: FileList) => { chatSendQueue.image(username, roomId, files); }, [roomId, username]),
    retry: useCallback((message: PendingMessage) => chatSendQueue.retry(username, roomId, message), [roomId, username]),
    dismiss: useCallback((message: PendingMessage) => chatSendQueue.remove(username, roomId, message.id), [roomId, username]),
    onEcho: useCallback((message: Message) => chatSendQueue.echo(username, roomId, message), [roomId, username]),
  };
}
