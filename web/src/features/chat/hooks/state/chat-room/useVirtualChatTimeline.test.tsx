import { act, cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useVirtualChatTimeline } from "./useVirtualChatTimeline";
import type { Message, PendingMessage } from "../../../types";

const { virtualizer, captureOptions } = vi.hoisted(() => ({
  captureOptions: vi.fn((options: { getItemKey: (index: number) => unknown }) => options),
  virtualizer: {
    getVirtualItems: vi.fn(() => []),
    getDistanceFromEnd: vi.fn(() => 0),
    getOffsetForIndex: vi.fn(() => [0, "start"]),
    options: { count: 1 },
    scrollToIndex: vi.fn(),
    scrollToEnd: vi.fn(),
    cancelScroll: vi.fn(),
  },
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: (options: { getItemKey: (index: number) => unknown }) => {
    captureOptions(options);
    return virtualizer;
  },
}));

const message: Message = {
  id: 1,
  senderUsername: "other",
  content: "message",
  chatType: "TEXT",
  imageUrlList: null,
  chatRoomUUID: "room",
  createdAt: "2026-01-01T00:00:00Z",
};

const defaultParams = {
  roomId: "room",
  messages: [message],
  hadUnreadOnEntry: true,
  newMessagesDividerIndex: 0,
  canAttemptEntryUnreadScroll: true,
  isEntryDataPending: false,
};

describe("useVirtualChatTimeline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.clearAllMocks();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uses the same virtual row key when a pending message is confirmed", () => {
    const pending: PendingMessage = { ...message, id: "local-1", clientId: "local-1", state: "pending" };
    const confirmed: Message = { ...message, id: 99, clientId: "local-1" };
    const { rerender } = renderHook(
      ({ messages }: { messages: (Message | PendingMessage)[] }) =>
        useVirtualChatTimeline({ ...defaultParams, messages, canAttemptEntryUnreadScroll: false }),
      { initialProps: { messages: [pending] as (Message | PendingMessage)[] } }
    );
    const pendingKey = captureOptions.mock.lastCall?.[0].getItemKey(0);
    rerender({ messages: [confirmed] });
    expect(captureOptions.mock.lastCall?.[0].getItemKey(0)).toBe(pendingKey);
  });

  it("keeps failed and legacy messages distinct from confirmed client IDs", () => {
    const failed: PendingMessage = { ...message, id: "same", clientId: "same", state: "failed" };
    const confirmed: Message = { ...message, id: 99, clientId: "same" };
    const legacy: Message = { ...message, id: "same" };
    renderHook(() => useVirtualChatTimeline({
      ...defaultParams,
      messages: [failed, confirmed, legacy],
      canAttemptEntryUnreadScroll: false,
    }));
    const options = captureOptions.mock.lastCall?.[0];
    expect(new Set([options?.getItemKey(0), options?.getItemKey(1), options?.getItemKey(2)]).size).toBe(3);
  });

  it("scrolls to the unread row once the entry snapshot is ready", () => {
    const { result, rerender } = renderHook(
      ({ ready }) => useVirtualChatTimeline({ ...defaultParams, canAttemptEntryUnreadScroll: ready }),
      { initialProps: { ready: false } }
    );
    act(() => {
      const scroll = document.createElement("div");
      const row = document.createElement("div");
      row.dataset.index = "0";
      scroll.append(row);
      result.current.scrollContainerRef.current = scroll;
    });
    rerender({ ready: true });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(0, { align: "start" });
    expect(result.current.entryScrollSettled).toBe(false);
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.entryScrollSettled).toBe(true);
    rerender({ ready: true });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledTimes(1);
  });

  it("does not reveal the list until the scroll reaches its target", () => {
    const { result, rerender } = renderHook(
      ({ ready }) => useVirtualChatTimeline({ ...defaultParams, hadUnreadOnEntry: false, canAttemptEntryUnreadScroll: ready }),
      { initialProps: { ready: false } }
    );
    const scroll = document.createElement("div");
    Object.defineProperties(scroll, {
      scrollHeight: { value: 1_000 },
      clientHeight: { value: 300 },
    });
    const row = document.createElement("div");
    row.dataset.index = "0";
    scroll.append(row);
    result.current.scrollContainerRef.current = scroll;
    rerender({ ready: true });
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.entryScrollSettled).toBe(false);
    scroll.scrollTop = 700;
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.entryScrollSettled).toBe(true);
  });

  it("waits for pending entry data before falling back to the latest message", () => {
    const { result, rerender } = renderHook(
      ({ ready, pending }) => useVirtualChatTimeline({
        ...defaultParams,
        canAttemptEntryUnreadScroll: ready,
        isEntryDataPending: pending,
      }),
      { initialProps: { ready: false, pending: true } }
    );
    const scroll = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.index = "0";
    scroll.append(row);
    result.current.scrollContainerRef.current = scroll;
    act(() => vi.advanceTimersByTime(300));
    expect(virtualizer.scrollToEnd).not.toHaveBeenCalled();
    expect(result.current.entryScrollSettled).toBe(false);
    rerender({ ready: true, pending: false });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(0, { align: "start" });
    expect(virtualizer.scrollToEnd).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.entryScrollSettled).toBe(true);
  });

  it("eventually falls back when initial data never resolves", () => {
    const { result } = renderHook(() => useVirtualChatTimeline({
      ...defaultParams,
      isEntryDataPending: true,
      canAttemptEntryUnreadScroll: false,
    }));
    const scroll = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.index = "0";
    scroll.append(row);
    result.current.scrollContainerRef.current = scroll;
    act(() => vi.advanceTimersByTime(600));
    expect(virtualizer.scrollToEnd).toHaveBeenCalledTimes(1);
    expect(result.current.entryScrollSettled).toBe(true);
  });

  it("applies a late unread position after showing cached messages", () => {
    const { result, rerender } = renderHook(
      ({ ready }) => useVirtualChatTimeline({ ...defaultParams, isEntryDataPending: !ready, canAttemptEntryUnreadScroll: ready }),
      { initialProps: { ready: false } }
    );
    const scroll = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.index = "0";
    scroll.append(row);
    result.current.scrollContainerRef.current = scroll;
    act(() => vi.advanceTimersByTime(600));
    expect(result.current.entryScrollSettled).toBe(true);
    expect(virtualizer.scrollToEnd).toHaveBeenCalledTimes(1);
    rerender({ ready: true });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(0, { align: "start" });
    rerender({ ready: true });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledTimes(1);
  });

  it("does not move to a late unread position after the user scrolls", () => {
    function Timeline({ ready }: { ready: boolean }) {
      const { scrollContainerRef } = useVirtualChatTimeline({ ...defaultParams, isEntryDataPending: !ready, canAttemptEntryUnreadScroll: ready });
      return <div data-testid="scroll" ref={scrollContainerRef} />;
    }
    const { getByTestId, rerender } = render(<Timeline ready={false} />);
    act(() => vi.advanceTimersByTime(600));
    fireEvent.wheel(getByTestId("scroll"));
    rerender(<Timeline ready />);
    expect(virtualizer.scrollToIndex).not.toHaveBeenCalled();
  });

  it("reinitializes after switching away and back before the other room is ready", () => {
    const { result, rerender } = renderHook(
      ({ roomId, ready }) => useVirtualChatTimeline({ ...defaultParams, roomId, canAttemptEntryUnreadScroll: ready }),
      { initialProps: { roomId: "room", ready: false } }
    );
    act(() => { result.current.scrollContainerRef.current = document.createElement("div"); });
    rerender({ roomId: "room", ready: true });
    rerender({ roomId: "other", ready: false });
    rerender({ roomId: "room", ready: true });
    expect(virtualizer.scrollToIndex).toHaveBeenCalledTimes(2);
  });

  it("does not override a user scroll during slow initial loading", () => {
    function Timeline() {
      const { scrollContainerRef } = useVirtualChatTimeline({ ...defaultParams, canAttemptEntryUnreadScroll: false });
      return <div data-testid="scroll" ref={scrollContainerRef} />;
    }
    const { getByTestId } = render(<Timeline />);
    fireEvent.wheel(getByTestId("scroll"));
    act(() => vi.advanceTimersByTime(3_000));
    expect(virtualizer.scrollToEnd).not.toHaveBeenCalled();
  });

  it("waits for the sent message to appear before scrolling to the end", () => {
    const initialMessages = [message];
    const { result, rerender } = renderHook(
      ({ messages }) => useVirtualChatTimeline({ ...defaultParams, messages, canAttemptEntryUnreadScroll: false }),
      { initialProps: { messages: initialMessages } }
    );
    act(() => result.current.scrollToLatest("afterLayout"));
    act(() => vi.advanceTimersByTime(100));
    expect(virtualizer.scrollToEnd).not.toHaveBeenCalled();

    rerender({ messages: [...initialMessages, { ...message, id: "pending-2" }] });
    expect(virtualizer.scrollToEnd).toHaveBeenCalledTimes(1);
    rerender({ messages: [...initialMessages, { ...message, id: "pending-2" }] });
    expect(virtualizer.scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending send scroll when the user scrolls before commit", () => {
    let messages = [message];
    let scrollToLatest: (mode: "immediate" | "afterLayout") => void = () => {};
    function Timeline() {
      const timeline = useVirtualChatTimeline({ ...defaultParams, messages, canAttemptEntryUnreadScroll: false });
      scrollToLatest = timeline.scrollToLatest;
      return <div data-testid="scroll" ref={timeline.scrollContainerRef} />;
    }
    const { getByTestId, rerender } = render(<Timeline />);
    act(() => scrollToLatest("afterLayout"));
    fireEvent.wheel(getByTestId("scroll"));
    messages = [...messages, { ...message, id: "pending-2" }];
    rerender(<Timeline />);
    expect(virtualizer.scrollToEnd).not.toHaveBeenCalled();
  });

  it("unblocks the list and targets the end if entry data never becomes ready", () => {
    const { result } = renderHook(() => useVirtualChatTimeline({ ...defaultParams, canAttemptEntryUnreadScroll: false }));
    const scroll = document.createElement("div");
    const row = document.createElement("div");
    row.dataset.index = "0";
    scroll.append(row);
    result.current.scrollContainerRef.current = scroll;
    expect(result.current.entryScrollSettled).toBe(false);
    act(() => vi.advanceTimersByTime(3_100));
    expect(result.current.entryScrollSettled).toBe(true);
    expect(virtualizer.scrollToEnd).toHaveBeenCalledTimes(1);
  });
});
