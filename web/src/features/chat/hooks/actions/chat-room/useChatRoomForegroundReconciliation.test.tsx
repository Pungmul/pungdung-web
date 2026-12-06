import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Toast } from "@/shared/store";

import { useChatRoomForegroundReconciliation } from "./useChatRoomForegroundReconciliation";
import * as chatApi from "../../../api";
import type { ChatRoomListItem } from "../../../types";
import { chatQueries } from "../../../queries";

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    value: hidden,
  });
}

describe("useChatRoomForegroundReconciliation", () => {
  beforeEach(() => {
    setDocumentHidden(false);
    vi.spyOn(chatApi, "loadChatLogs").mockResolvedValue({ messages: [], hasMore: false, nextCursor: null });
    vi.spyOn(chatApi, "loadChatRoomList").mockResolvedValue([]);
    vi.spyOn(chatApi, "loadChatRoomInfo").mockResolvedValue({
      chatRoomInfo: { chatRoomUUID: "room-1", roomName: "방", profileImageUrl: null, group: false, type: "NORMAL", relatedId: null },
      userInfoList: [],
      messageList: { list: [], hasMore: false, nextCursor: null },
      userInitReadList: [],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
    setDocumentHidden(false);
  });

  it("늦은 기존 조회가 복구 스냅샷을 덮지 않는다", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const oldResolvers: Array<(value: unknown) => void> = [];
    const keys = [chatQueries.roomInfinite("room-1").queryKey, chatQueries.room("room-1").queryKey, chatQueries.roomList().queryKey];
    const oldRequests = keys.map((queryKey) => client.fetchQuery({
      queryKey,
      queryFn: () => new Promise((resolve) => { oldResolvers.push(resolve); }),
    }).catch(() => undefined));
    const freshPage = { messages: [], hasMore: false, nextCursor: null };
    vi.mocked(chatApi.loadChatLogs).mockResolvedValue(freshPage);
    const { result } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1", readSign: vi.fn(), isConnected: true, isMessageTopicReady: true,
    }), { wrapper: createWrapper(client) });
    await waitFor(() => expect(result.current.hasAuthoritativeSnapshot).toBe(true));
    const latest = keys.map((key) => client.getQueryData(key));
    oldResolvers.forEach((resolve) => resolve("오래된 응답"));
    await act(async () => { await Promise.all(oldRequests); });
    expect(keys.map((key) => client.getQueryData(key))).toEqual(latest);
  });

  it("조회 취소 중 방을 나가면 이전 복구 결과를 반영하지 않는다", async () => {
    const client = new QueryClient();
    const finishes: Array<() => void> = [];
    vi.spyOn(client, "cancelQueries").mockImplementation(() => new Promise<void>((resolve) => { finishes.push(resolve); }));
    const { unmount } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1", readSign: vi.fn(), isConnected: true, isMessageTopicReady: true,
    }), { wrapper: createWrapper(client) });
    await waitFor(() => expect(finishes).toHaveLength(3));
    unmount();
    await act(async () => { finishes.forEach((finish) => finish()); });
    expect(client.getQueryData(chatQueries.roomInfinite("room-1").queryKey)).toBeUndefined();
    expect(client.getQueryData(chatQueries.room("room-1").queryKey)).toBeUndefined();
  });

  it("복귀 시 서버 미읽음 수에 맞추되 첫 페이지는 100개로 제한한다", async () => {
    vi.spyOn(chatApi, "loadChatRoomList").mockResolvedValue([
      { chatRoomUUID: "room-1", unreadCount: 120 } as ChatRoomListItem,
    ]);
    renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1", readSign: vi.fn(), isConnected: true,
    }), { wrapper: createWrapper(new QueryClient()) });
    await act(async () => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledWith("room-1", undefined, 100, expect.any(AbortSignal));
  });

  it("백그라운드에서 포어그라운드로 돌아오면 gap 보정 후 readSign을 실행한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));

    const queryClient = new QueryClient();
    const readSign = vi.fn();

    renderHook(
      () =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected: true,
        }),
      { wrapper: createWrapper(queryClient) }
    );

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });

    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));

    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });

    expect(chatApi.loadChatLogs).toHaveBeenCalledWith("room-1", undefined, 20, expect.any(AbortSignal));
    expect(readSign).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("gap이 비어 있어도 타임라인에 메시지가 있으면 readSign을 호출한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));

    const queryClient = new QueryClient();
    const readSign = vi.fn();
    const timelineMessagesRef = {
      current: [
        { id: 88, createdAt: "2026-05-20T00:00:00.000Z" },
        { id: 92, createdAt: "2026-05-20T00:00:01.000Z" },
      ],
    };

    renderHook(
      () =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected: true,
          timelineMessagesRef,
        }),
      { wrapper: createWrapper(queryClient) }
    );

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });

    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));

    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });

    expect(readSign).toHaveBeenCalledWith({
      upToMessageId: 92,
      source: "foreground-gap",
    });

    vi.useRealTimers();
  });

  it("gap 메시지가 있으면 최신 messageId로 readSign을 호출한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));

    vi.spyOn(chatApi, "loadChatLogs").mockResolvedValue({ messages: [
      {
        id: 101,
        senderUsername: "u2",
        content: "gap",
        chatType: "TEXT",
        imageUrlList: null,
        chatRoomUUID: "room-1",
        createdAt: "2026-05-20T00:00:00.000Z",
      },
      {
        id: 105,
        senderUsername: "u2",
        content: "latest gap",
        chatType: "TEXT",
        imageUrlList: null,
        chatRoomUUID: "room-1",
        createdAt: "2026-05-20T00:00:01.000Z",
      },
    ], hasMore: false, nextCursor: null });

    const queryClient = new QueryClient();
    const readSign = vi.fn();

    renderHook(
      () =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected: true,
        }),
      { wrapper: createWrapper(queryClient) }
    );

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });

    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));

    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });

    expect(readSign).toHaveBeenCalledWith({
      upToMessageId: 105,
      source: "foreground-gap",
    });

    vi.useRealTimers();
  });

  it("소켓 reconnect 시 gap 보정을 실행한다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));

    const queryClient = new QueryClient();
    const readSign = vi.fn();

    const { rerender } = renderHook(
      ({ isConnected }: { isConnected: boolean }) =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected,
        }),
      {
        wrapper: createWrapper(queryClient),
        initialProps: { isConnected: true },
      }
    );

    rerender({ isConnected: false });

    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));

    await act(async () => {
      rerender({ isConnected: true });
      await Promise.resolve();
    });

    expect(chatApi.loadChatLogs).toHaveBeenCalledWith("room-1", undefined, 20, expect.any(AbortSignal));
    expect(readSign).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("visibilitychange와 pageshow가 연달아 발생해도 중복 보정하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));

    const queryClient = new QueryClient();
    const readSign = vi.fn();

    renderHook(
      () =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected: true,
        }),
      { wrapper: createWrapper(queryClient) }
    );

    act(() => {
      setDocumentHidden(true);
      window.dispatchEvent(new Event("pagehide"));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));

    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new PageTransitionEvent("pageshow"));
      await Promise.resolve();
    });

    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    expect(readSign).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("채팅 토픽이 준비되기 전에는 내역을 조회하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));
    const queryClient = new QueryClient();
    const readSign = vi.fn();
    const { rerender } = renderHook(
      ({ isMessageTopicReady }) =>
        useChatRoomForegroundReconciliation({
          roomId: "room-1",
          readSign,
          isConnected: true,
          isMessageTopicReady,
        }),
      {
        wrapper: createWrapper(queryClient),
        initialProps: { isMessageTopicReady: false },
      }
    );

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    vi.setSystemTime(new Date("2026-05-20T00:00:01.000Z"));
    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(chatApi.loadChatLogs).not.toHaveBeenCalled();

    await act(async () => {
      rerender({ isMessageTopicReady: true });
      await Promise.resolve();
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledWith("room-1", undefined, 20, expect.any(AbortSignal));
    vi.useRealTimers();
  });

  it("복귀 후 이전 연결의 준비 상태로 조회하지 않고 새 구독을 기다린다", async () => {
    const queryClient = new QueryClient();
    const { rerender, result } = renderHook(
      ({ ready }) => useChatRoomForegroundReconciliation({
        roomId: "room-1", readSign: vi.fn(), isConnected: true,
        isMessageTopicReady: ready,
      }),
      { wrapper: createWrapper(queryClient), initialProps: { ready: true } }
    );
    vi.mocked(chatApi.loadChatLogs).mockClear();
    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.holdRealtime).toBe(true);
    expect(chatApi.loadChatLogs).not.toHaveBeenCalled();
    await act(async () => { rerender({ ready: false }); });
    await act(async () => { rerender({ ready: true }); });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    expect(result.current.holdRealtime).toBe(false);
  });

  it("조회가 진행 중인 방에서 다른 방으로 이동하면 새 방 조회가 시작된다", async () => {
    const readSign = vi.fn();
    const readBlockedRef = { current: true };
    let resolveOld: ((value: Awaited<ReturnType<typeof chatApi.loadChatLogs>>) => void) | undefined;
    vi.mocked(chatApi.loadChatLogs).mockImplementation((roomId) => {
      if (roomId === "room-1") return new Promise((resolve) => { resolveOld = resolve; });
      return Promise.resolve({ messages: [], hasMore: false, nextCursor: null });
    });
    const { result, rerender } = renderHook(
      ({ roomId }) => useChatRoomForegroundReconciliation({
        roomId, readSign, isConnected: true, isMessageTopicReady: true, readBlockedRef,
      }),
      { wrapper: createWrapper(new QueryClient()), initialProps: { roomId: "room-1" } },
    );
    await act(async () => { await Promise.resolve(); });
    const oldSignal = vi.mocked(chatApi.loadChatLogs).mock.calls[0]?.[3];
    expect(oldSignal).toBeDefined();
    await act(async () => { rerender({ roomId: "room-2" }); });
    expect(oldSignal?.aborted).toBe(true);
    expect(chatApi.loadChatLogs).toHaveBeenCalledWith("room-2", undefined, 20, expect.any(AbortSignal));
    expect(result.current.holdRealtime).toBe(false);
    await act(async () => { resolveOld?.({ messages: [], hasMore: false, nextCursor: null }); });
    expect(result.current.holdRealtime).toBe(false);
  });

  it("구독이 해제되면 읽음을 막고 재구독 확인 뒤 내역을 다시 조회한다", async () => {
    const readBlockedRef = { current: true };
    const readSign = vi.fn();
    const { result, rerender } = renderHook(
      ({ ready }) => useChatRoomForegroundReconciliation({
        roomId: "room-1", readSign, isConnected: true,
        isMessageTopicReady: ready, readBlockedRef,
      }),
      { wrapper: createWrapper(new QueryClient()), initialProps: { ready: true } },
    );

    await act(async () => { await Promise.resolve(); });
    expect(result.current.hasAuthoritativeSnapshot).toBe(true);
    readBlockedRef.current = false;
    await act(async () => { rerender({ ready: false }); });
    expect(result.current.hasAuthoritativeSnapshot).toBe(true);
    expect(readBlockedRef.current).toBe(true);
    expect(result.current.holdRealtime).toBe(true);
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    await act(async () => { rerender({ ready: true }); });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(2);
    expect(result.current.holdRealtime).toBe(false);
  });

  it("조회 중 구독이 끊기면 이전 조회를 취소하고 새 receipt 뒤 다시 조회한다", async () => {
    const readBlockedRef = { current: true };
    const readSign = vi.fn();
    let resolveOld: ((value: Awaited<ReturnType<typeof chatApi.loadChatLogs>>) => void) | undefined;
    vi.mocked(chatApi.loadChatLogs)
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue({ messages: [], hasMore: false, nextCursor: null });
    const { result, rerender } = renderHook(
      ({ ready }) => useChatRoomForegroundReconciliation({
        roomId: "room-1", readSign, isConnected: true,
        isMessageTopicReady: ready, readBlockedRef,
      }),
      { wrapper: createWrapper(new QueryClient()), initialProps: { ready: true } },
    );
    await act(async () => { await Promise.resolve(); });
    const oldSignal = vi.mocked(chatApi.loadChatLogs).mock.calls[0]?.[3];
    await act(async () => { rerender({ ready: false }); });
    expect(oldSignal?.aborted).toBe(true);
    expect(result.current.holdRealtime).toBe(true);
    expect(readBlockedRef.current).toBe(true);
    await act(async () => { rerender({ ready: true }); });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(2);
    expect(result.current.holdRealtime).toBe(false);
    await act(async () => { resolveOld?.({ messages: [], hasMore: false, nextCursor: null }); });
    expect(result.current.holdRealtime).toBe(false);
  });

  it("내역 조회가 실패하면 실시간 메시지와 읽음 처리를 계속 보류한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(chatApi, "loadChatLogs").mockRejectedValue(new Error("offline"));
    const readBlockedRef = { current: false };
    const readSign = vi.fn();
    const { result } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1", readSign, isConnected: true, readBlockedRef,
    }), { wrapper: createWrapper(new QueryClient()) });
    await act(async () => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current.holdRealtime).toBe(true);
    expect(readBlockedRef.current).toBe(true);
    expect(readSign).not.toHaveBeenCalled();
  });

  it("내역 조회가 반복 실패하면 첫 실패와 마지막 실패를 알리고 더 재조회하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const show = vi.spyOn(Toast, "show").mockImplementation(() => {});
    vi.spyOn(chatApi, "loadChatLogs").mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1",
      readSign: vi.fn(),
      isConnected: true,
    }), { wrapper: createWrapper(new QueryClient()) });

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(5);
    expect(show).toHaveBeenCalledTimes(2);
    expect(show).toHaveBeenNthCalledWith(1, expect.objectContaining({
      type: "error",
      message: "인터넷 연결을 확인한 후 다시 시도해 주세요.",
    }));
    expect(show).toHaveBeenNthCalledWith(2, expect.objectContaining({
      type: "error",
      message: "인터넷 연결을 확인한 후 다시 시도해 주세요.",
    }));
    expect(result.current.isSyncFailed).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(8_000);
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(5);
  });

  it("방을 나가면 진행 중인 내역 조회를 끊고 재시도를 예약하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));
    vi.spyOn(chatApi, "loadChatLogs").mockImplementation(() => new Promise<never>(() => {}));
    const { unmount } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1",
      readSign: vi.fn(),
      isConnected: true,
    }), { wrapper: createWrapper(new QueryClient()) });

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    const signal = vi.mocked(chatApi.loadChatLogs).mock.calls[0]?.[3];
    unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
  });

  it("방을 나가면 예약된 내역 재조회를 시작하지 않는다", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-20T00:00:00.000Z"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const show = vi.spyOn(Toast, "show").mockImplementation(() => {});
    vi.spyOn(chatApi, "loadChatLogs").mockRejectedValue(new Error("offline"));
    const { unmount } = renderHook(() => useChatRoomForegroundReconciliation({
      roomId: "room-1",
      readSign: vi.fn(),
      isConnected: true,
    }), { wrapper: createWrapper(new QueryClient()) });

    act(() => {
      setDocumentHidden(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(async () => {
      setDocumentHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(chatApi.loadChatLogs).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
  });
});
