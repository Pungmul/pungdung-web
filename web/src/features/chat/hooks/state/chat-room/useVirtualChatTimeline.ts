"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useVirtualizer } from "@tanstack/react-virtual";

import {
  ENTRY_SCROLL_INITIAL_DATA_TIMEOUT_MS,
  ENTRY_SCROLL_OFFSET_ABOVE_LATEST_MESSAGE_COUNT,
  ENTRY_SCROLL_POSITION_TIMEOUT_MS,
  ENTRY_SCROLL_SETTLE_TIMEOUT_MS,
  MESSAGE_LIST_GAP_PX,
  SCROLL_TO_LATEST_BUTTON_GAP_PX,
  SHOW_SCROLL_TO_LATEST_BUTTON_THRESHOLD_PX,
} from "../../../constants/ui.constants";
import type { Message, PendingMessage } from "../../../types";

type Params = {
  roomId: string;
  messages: readonly (Message | PendingMessage)[];
  hadUnreadOnEntry: boolean;
  newMessagesDividerIndex: number | null;
  canAttemptEntryUnreadScroll: boolean;
  isEntryDataPending: boolean;
};

export function useVirtualChatTimeline({
  roomId,
  messages,
  hadUnreadOnEntry,
  newMessagesDividerIndex,
  canAttemptEntryUnreadScroll,
  isEntryDataPending,
}: Params) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const sendFormContainerRef = useRef<HTMLDivElement>(null);
  const handledRoomIdRef = useRef<string | null>(null);
  const fallbackRoomIdRef = useRef<string | null>(null);
  const entrySettleFrameRef = useRef<number | null>(null);
  const userInteractedRef = useRef(false);
  const pendingLatestScrollRef = useRef<readonly (Message | PendingMessage)[] | null>(null);
  const cancelPendingLatestScroll = useCallback(() => {
    pendingLatestScrollRef.current = null;
  }, []);
  const [entryRoomId, setEntryRoomId] = useState<string | null>(null);
  const [sendFormHeightPx, setSendFormHeightPx] = useState(0);
  const confirmedClientIds = useMemo(
    () => new Set(messages.filter((message) => !("state" in message)).map((message) => message.clientId).filter(Boolean)),
    [messages]
  );
  const getItemKey = useCallback(
    (index: number) => {
      const message = messages[index];
      if (!message) return `index:${index}`;
      if ("state" in message && message.state === "failed" && (!message.clientId || confirmedClientIds.has(message.clientId))) {
        return `failed:${String(message.id)}`;
      }
      return message.clientId
        ? `client:${message.clientId}`
        : `message:${String(message.id)}`;
    },
    [confirmedClientIds, messages]
  );
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLLIElement>({
    count: messages.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 72,
    getItemKey,
    anchorTo: "end",
    followOnAppend: entryRoomId === roomId,
    scrollEndThreshold: SHOW_SCROLL_TO_LATEST_BUTTON_THRESHOLD_PX,
    overscan: 8,
    gap: MESSAGE_LIST_GAP_PX,
    paddingStart: 24,
    paddingEnd: 24,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const hasMessages = messages.length > 0;

  useLayoutEffect(() => {
    cancelPendingLatestScroll();
    if (entrySettleFrameRef.current !== null) {
      cancelAnimationFrame(entrySettleFrameRef.current);
      entrySettleFrameRef.current = null;
    }
    handledRoomIdRef.current = null;
    fallbackRoomIdRef.current = null;
    userInteractedRef.current = false;
    setEntryRoomId(null);
  }, [cancelPendingLatestScroll, roomId]);

  useEffect(() => {
    const scroll = scrollContainerRef.current;
    if (!scroll) return;
    const markInteraction = () => {
      userInteractedRef.current = true;
      cancelPendingLatestScroll();
    };
    scroll.addEventListener("wheel", markInteraction, { passive: true });
    const markScrollbarInteraction = (event: PointerEvent) => {
      if (event.target === scroll) markInteraction();
    };
    const markKeyboardScroll = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) markInteraction();
    };
    scroll.addEventListener("touchmove", markInteraction, { passive: true });
    scroll.addEventListener("pointerdown", markScrollbarInteraction, { passive: true });
    scroll.addEventListener("keydown", markKeyboardScroll);
    return () => {
      scroll.removeEventListener("wheel", markInteraction);
      scroll.removeEventListener("touchmove", markInteraction);
      scroll.removeEventListener("pointerdown", markScrollbarInteraction);
      scroll.removeEventListener("keydown", markKeyboardScroll);
    };
  }, [cancelPendingLatestScroll, roomId]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const scroll = scrollContainerRef.current;
    const sendForm = sendFormContainerRef.current;
    if (!viewport || !scroll || !sendForm) return;

    let followKeyboard = false;
    let previousHeight = viewport.height;
    let frame: number | null = null;
    const stopFollowing = () => {
      followKeyboard = false;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    };
    const handleFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement) || !sendForm.contains(event.target)) return;
      followKeyboard = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2;
      previousHeight = viewport.height;
    };
    const handleResize = () => {
      const isShrinking = viewport.height < previousHeight;
      previousHeight = viewport.height;
      if (!followKeyboard || !isShrinking) return;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = null;
        if (followKeyboard) virtualizer.scrollToEnd();
      });
    };

    sendForm.addEventListener("focusin", handleFocus);
    sendForm.addEventListener("focusout", stopFollowing);
    scroll.addEventListener("touchmove", stopFollowing, { passive: true });
    scroll.addEventListener("wheel", stopFollowing, { passive: true });
    viewport.addEventListener("resize", handleResize);
    return () => {
      stopFollowing();
      sendForm.removeEventListener("focusin", handleFocus);
      sendForm.removeEventListener("focusout", stopFollowing);
      scroll.removeEventListener("touchmove", stopFollowing);
      scroll.removeEventListener("wheel", stopFollowing);
      viewport.removeEventListener("resize", handleResize);
    };
  }, [roomId, virtualizer]);

  useLayoutEffect(() => {
    const sendForm = sendFormContainerRef.current;
    if (!sendForm) return;
    const measure = () => setSendFormHeightPx(sendForm.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sendForm);
    return () => observer.disconnect();
  }, []);

  const settleEntryAfterPositioning = useCallback((targetIndex: number | null) => {
    if (entrySettleFrameRef.current !== null) {
      cancelAnimationFrame(entrySettleFrameRef.current);
    }
    const deadline = performance.now() + ENTRY_SCROLL_POSITION_TIMEOUT_MS;
    let previousOffset: number | null = null;
    let stableFrames = 0;

    const checkPosition = () => {
      const scroll = scrollContainerRef.current;
      if (!scroll) return;
      const target = targetIndex === null
        ? scroll.scrollHeight - scroll.clientHeight
        : virtualizer.getOffsetForIndex(targetIndex, "start")?.[0];
      const rowIndex = targetIndex ?? virtualizer.options.count - 1;
      const targetRow = scroll.querySelector(`[data-index="${rowIndex}"]`);
      const positioned = target !== undefined && targetRow !== null &&
        Math.abs(scroll.scrollTop - Math.max(0, target)) <= 1;
      stableFrames = positioned && previousOffset !== null &&
        Math.abs(previousOffset - scroll.scrollTop) <= 1 ? stableFrames + 1 : 0;
      previousOffset = scroll.scrollTop;

      if (stableFrames >= 2 || performance.now() >= deadline) {
        entrySettleFrameRef.current = null;
        setEntryRoomId(roomId);
        return;
      }
      entrySettleFrameRef.current = requestAnimationFrame(checkPosition);
    };

    entrySettleFrameRef.current = requestAnimationFrame(checkPosition);
  }, [roomId, virtualizer]);

  useLayoutEffect(() => {
    if (!canAttemptEntryUnreadScroll || !scrollContainerRef.current) return;
    const isLateSnapshot = fallbackRoomIdRef.current === roomId;
    if (handledRoomIdRef.current === roomId && !isLateSnapshot) return;
    fallbackRoomIdRef.current = null;
    if (isLateSnapshot && (userInteractedRef.current || !hadUnreadOnEntry)) return;
    const target = newMessagesDividerIndex !== null
      ? newMessagesDividerIndex
      : Math.max(0, messages.length - ENTRY_SCROLL_OFFSET_ABOVE_LATEST_MESSAGE_COUNT);
    if (!userInteractedRef.current) {
      if (hadUnreadOnEntry) {
        virtualizer.scrollToIndex(target, { align: "start" });
      } else {
        virtualizer.scrollToEnd();
      }
    }
    handledRoomIdRef.current = roomId;
    if (userInteractedRef.current) {
      setEntryRoomId(roomId);
    } else {
      settleEntryAfterPositioning(hadUnreadOnEntry ? target : null);
    }
  }, [canAttemptEntryUnreadScroll, hadUnreadOnEntry, messages.length, newMessagesDividerIndex, roomId, settleEntryAfterPositioning, virtualizer]);

  useEffect(() => {
    if (entryRoomId === roomId || !hasMessages) return;
    const timeout = window.setTimeout(() => {
      if (handledRoomIdRef.current !== roomId) {
        handledRoomIdRef.current = roomId;
        fallbackRoomIdRef.current = roomId;
        if (!userInteractedRef.current) {
          virtualizer.scrollToEnd();
          settleEntryAfterPositioning(null);
          return;
        }
      }
      setEntryRoomId(roomId);
    }, isEntryDataPending ? ENTRY_SCROLL_INITIAL_DATA_TIMEOUT_MS : ENTRY_SCROLL_SETTLE_TIMEOUT_MS);
    return () => window.clearTimeout(timeout);
  }, [entryRoomId, hasMessages, isEntryDataPending, roomId, settleEntryAfterPositioning, virtualizer]);

  useLayoutEffect(() => {
    const requestedMessages = pendingLatestScrollRef.current;
    if (requestedMessages === null || requestedMessages === messages) return;
    cancelPendingLatestScroll();
    virtualizer.scrollToEnd();
  }, [cancelPendingLatestScroll, messages, virtualizer]);

  const scrollToLatest = useCallback((mode: "immediate" | "afterLayout" = "afterLayout") => {
    cancelPendingLatestScroll();
    if (mode === "immediate") {
      virtualizer.scrollToEnd();
      return;
    }

    pendingLatestScrollRef.current = messages;
  }, [cancelPendingLatestScroll, messages, virtualizer]);

  useEffect(() => () => {
    cancelPendingLatestScroll();
    if (entrySettleFrameRef.current !== null) {
      cancelAnimationFrame(entrySettleFrameRef.current);
      entrySettleFrameRef.current = null;
    }
    virtualizer.cancelScroll();
  }, [cancelPendingLatestScroll, virtualizer]);

  return {
    scrollContainerRef,
    sendFormContainerRef,
    virtualizer,
    virtualItems,
    entryScrollSettled: entryRoomId === roomId,
    scrollToLatest,
    showScrollToLatestButton: virtualizer.getDistanceFromEnd() > SHOW_SCROLL_TO_LATEST_BUTTON_THRESHOLD_PX,
    sendFormBottomOffsetPx: sendFormHeightPx + SCROLL_TO_LATEST_BUTTON_GAP_PX,
  };
}
