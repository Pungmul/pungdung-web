"use client";

import { type RefObject,useCallback, useEffect, useRef, useState } from "react";

import type { InfiniteData } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";

import { Toast } from "@/shared/store";

import { fetchForegroundWithRetry } from "./fetch-foreground-with-retry";
import { loadChatLogs, loadChatRoomInfo, loadChatRoomList } from "../../../api";
import { FOREGROUND_RECONCILE_THROTTLE_MS } from "../../../constants";
import { logReadSignDebug } from "../../../lib/read-receipt/read-sign-debug-log";
import { chatQueries } from "../../../queries";
import {
  applyChatRoomGapMessagesToRoomList,
  resolveInitialChatLogPageSize,
  resolveLatestNumericMessageIdFromList,
  resolveUnreadCountFromRoomList,
} from "../../../services";
import type { ReadSignFn } from "../../../socket/read-sign.types";
import type { ReadSignTimelineMessagesRef } from "../../../socket/useRoomReadSocket";
import type { ChatLogCursorPage } from "../../../types";

type UseChatRoomForegroundReconciliationParams = {
  roomId: string;
  readSign: ReadSignFn;
  isConnected: boolean;
  timelineMessagesRef?: ReadSignTimelineMessagesRef;
  /** 현재 연결의 채팅 토픽 RECEIPT 이후만 내역 조회를 시작한다. */
  isMessageTopicReady?: boolean;
  readBlockedRef?: RefObject<boolean>;
};

/**
 * 백그라운드·reconnect 동안 놓친 소켓 메시지를 REST 역방향 조회로 보정한다.
 */
export function useChatRoomForegroundReconciliation({
  roomId,
  readSign,
  isConnected,
  timelineMessagesRef,
  isMessageTopicReady: topicReady,
  readBlockedRef,
}: UseChatRoomForegroundReconciliationParams) {
  const isMessageTopicReady = topicReady ?? true;
  const requiresSubscriptionReceipt = topicReady !== undefined;
  const queryClient = useQueryClient();
  const enteredBackgroundRef = useRef(false);
  const wasDisconnectedRef = useRef(!isConnected);
  const lastReconciledAtRef = useRef(0);
  const reconcileInFlightRef = useRef(false);
  const reconcileSequenceRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const deferredUntilReadyRef = useRef(topicReady !== undefined);
  const waitingForNewSubscriptionRef = useRef(false);
  const [holdRealtime, setHoldRealtime] = useState(topicReady !== undefined);
  const [hasAuthoritativeSnapshot, setHasAuthoritativeSnapshot] = useState(false);
  const [isSyncFailed, setIsSyncFailed] = useState(false);
  const [snapshotCycle, setSnapshotCycle] = useState(0);

  const reconcile = useCallback(() => {
    if (!roomId || document.hidden || reconcileInFlightRef.current) {
      return;
    }

    if (!isConnected || !isMessageTopicReady || waitingForNewSubscriptionRef.current) {
      if (readBlockedRef) readBlockedRef.current = true;
      deferredUntilReadyRef.current = true;
      setHoldRealtime(true);
      return;
    }

    const now = Date.now();
    if (!deferredUntilReadyRef.current && now - lastReconciledAtRef.current < FOREGROUND_RECONCILE_THROTTLE_MS) {
      return;
    }
    deferredUntilReadyRef.current = false;
    lastReconciledAtRef.current = now;
    reconcileInFlightRef.current = true;
    const sequence = ++reconcileSequenceRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    if (readBlockedRef) readBlockedRef.current = true;
    setHoldRealtime(true);
    setIsSyncFailed(false);

    void (async () => {
      try {
        let firstFailure = true;
        const { page, room, rooms } = await fetchForegroundWithRetry({
          fetch: async (signal) => {
            const [rooms, room] = await Promise.all([
              loadChatRoomList(signal),
              loadChatRoomInfo(roomId, signal),
            ]);
            if (signal.aborted) throw new Error("reconciliation cancelled");
            const size = resolveInitialChatLogPageSize(resolveUnreadCountFromRoomList(rooms, roomId));
            const page = await loadChatLogs(roomId, undefined, size, signal);
            return { page, room, rooms };
          },
          signal: controller.signal,
          onFailure: (final) => {
            if (sequence !== reconcileSequenceRef.current) return;
            if (firstFailure || final) {
              Toast.show({ type: "error", message: "인터넷 연결을 확인한 후 다시 시도해 주세요." });
            }
            if (final) setIsSyncFailed(true);
            firstFailure = false;
          },
        });
        if (sequence !== reconcileSequenceRef.current) return;
        await Promise.all([
          queryClient.cancelQueries({ queryKey: chatQueries.roomInfinite(roomId).queryKey, exact: true }, { revert: false }),
          queryClient.cancelQueries({ queryKey: chatQueries.room(roomId).queryKey, exact: true }, { revert: false }),
          queryClient.cancelQueries({ queryKey: chatQueries.roomList().queryKey, exact: true }, { revert: false }),
        ]);
        if (controller.signal.aborted || sequence !== reconcileSequenceRef.current) return;
        const gapMessages = page.messages;
        queryClient.setQueryData(chatQueries.room(roomId).queryKey, room);
        queryClient.setQueryData<InfiniteData<ChatLogCursorPage>>(
          chatQueries.roomInfinite(roomId).queryKey,
          { pages: [page], pageParams: [undefined] }
        );
        queryClient.setQueryData(
          chatQueries.roomList().queryKey,
          (prev) => applyChatRoomGapMessagesToRoomList(prev ?? rooms, roomId, gapMessages)
        );
        setHasAuthoritativeSnapshot(true);
        setSnapshotCycle((cycle) => cycle + 1);

        const latestGapMessageId =
          resolveLatestNumericMessageIdFromList(gapMessages);
        const latestTimelineMessageId = resolveLatestNumericMessageIdFromList(
          timelineMessagesRef?.current ?? []
        );
        const upToMessageId = latestGapMessageId ?? latestTimelineMessageId;
        logReadSignDebug("foreground_gap.readSign", {
          roomId,
          gapMessageCount: gapMessages.length,
          latestGapMessageId,
          latestTimelineMessageId,
          upToMessageId,
        });
        if (!readBlockedRef && upToMessageId !== null) {
          readSign({
            upToMessageId,
            source: "foreground-gap",
          });
        }
        setHoldRealtime(false);
      } catch (error) {
        if (sequence === reconcileSequenceRef.current) {
          console.error("Chat foreground reconciliation failed:", error);
        }
      } finally {
        if (sequence === reconcileSequenceRef.current) {
          reconcileInFlightRef.current = false;
          abortRef.current = null;
        }
      }
    })();
  }, [isConnected, isMessageTopicReady, queryClient, readBlockedRef, readSign, roomId, timelineMessagesRef]);

  useEffect(() => {
    deferredUntilReadyRef.current = requiresSubscriptionReceipt;
    waitingForNewSubscriptionRef.current = false;
    lastReconciledAtRef.current = 0;
    setHasAuthoritativeSnapshot(false);
    setIsSyncFailed(false);
    if (requiresSubscriptionReceipt) {
      if (readBlockedRef) readBlockedRef.current = true;
      setHoldRealtime(true);
    }
  }, [roomId, requiresSubscriptionReceipt, readBlockedRef]);

  useEffect(() => {
    if (!isMessageTopicReady) {
      waitingForNewSubscriptionRef.current = false;
      if (requiresSubscriptionReceipt) {
        deferredUntilReadyRef.current = true;
        if (readBlockedRef) readBlockedRef.current = true;
        setHoldRealtime(true);
        if (reconcileInFlightRef.current) {
          abortRef.current?.abort();
          reconcileSequenceRef.current += 1;
          reconcileInFlightRef.current = false;
        }
      }
      return;
    }
    if (!deferredUntilReadyRef.current) return;
    reconcile();
  }, [isMessageTopicReady, readBlockedRef, reconcile, requiresSubscriptionReceipt]);

  useEffect(() => {
    const pauseForBackground = () => {
      enteredBackgroundRef.current = true;
      setIsSyncFailed(false);
      abortRef.current?.abort();
      reconcileSequenceRef.current += 1;
      reconcileInFlightRef.current = false;
      if (readBlockedRef) readBlockedRef.current = true;
      waitingForNewSubscriptionRef.current = requiresSubscriptionReceipt && isMessageTopicReady;
      setHoldRealtime(true);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseForBackground();
        return;
      }

      if (!enteredBackgroundRef.current) return;
      enteredBackgroundRef.current = false;
      reconcile();
    };

    const handlePageHide = () => {
      pauseForBackground();
    };

    const handlePageShow = () => {
      if (!enteredBackgroundRef.current) return;
      enteredBackgroundRef.current = false;
      reconcile();
    };

    const handleOnline = () => {
      reconcile();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", handleOnline);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("online", handleOnline);
    };
  }, [isMessageTopicReady, readBlockedRef, reconcile, requiresSubscriptionReceipt]);

  useEffect(() => () => {
    abortRef.current?.abort();
    abortRef.current = null;
    reconcileSequenceRef.current += 1;
    reconcileInFlightRef.current = false;
  }, [roomId]);

  useEffect(() => {
    if (!isConnected) {
      wasDisconnectedRef.current = true;
      if (topicReady !== undefined) {
        abortRef.current?.abort();
        reconcileSequenceRef.current += 1;
        reconcileInFlightRef.current = false;
        waitingForNewSubscriptionRef.current = isMessageTopicReady;
        deferredUntilReadyRef.current = true;
        if (readBlockedRef) readBlockedRef.current = true;
        setHoldRealtime(true);
      }
      return;
    }

    if (!wasDisconnectedRef.current) {
      return;
    }

    wasDisconnectedRef.current = false;
    reconcile();
  }, [isConnected, isMessageTopicReady, readBlockedRef, reconcile, topicReady]);

  return { holdRealtime, hasAuthoritativeSnapshot, isSyncFailed, snapshotCycle };
}
