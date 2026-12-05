import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ sendText: vi.fn(), sendImage: vi.fn() }));
vi.mock("../../../api", () => ({ sendTextMessage: mocks.sendText, sendImageMessage: mocks.sendImage }));
vi.mock("../../../lib/indexed-db/open-chat-cache-db", () => ({
  flushChatCacheWrites: vi.fn().mockResolvedValue(undefined),
  withChatCacheStore: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/shared/store", () => ({ Toast: { show: vi.fn() } }));

import { useChatSendQueue } from "./useChatSendQueue";
import { chatSendQueue } from "../../../services/message/chat-send-queue";

describe("useChatSendQueue 복구 주기", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.sendText.mockReset();
    mocks.sendText.mockResolvedValue(undefined);
    chatSendQueue.connected();
  });
  afterEach(() => { vi.useRealTimers(); });

  it("연결 전 준비가 적용된 뒤 복구 주기가 완료되면 대기 메시지를 보낸다", async () => {
    const username = "cycle-before-timeout";
    const roomId = "cycle-before-timeout";
    const { result, rerender, unmount } = renderHook(
      ({ snapshotCycle }) => useChatSendQueue({ username, roomId, ready: true, failed: false, snapshotCycle }),
      { initialProps: { snapshotCycle: 0 } },
    );
    act(() => {
      chatSendQueue.disconnect();
      chatSendQueue.setReady(username, roomId, true, false);
      void result.current.sendText("waiting");
      chatSendQueue.connected();
    });
    expect(mocks.sendText).not.toHaveBeenCalled();
    await act(async () => { rerender({ snapshotCycle: 1 }); });
    expect(mocks.sendText).toHaveBeenCalledOnce();
    expect(mocks.sendText).toHaveBeenCalledWith(roomId, expect.objectContaining({ content: "waiting" }), expect.any(AbortSignal));
    unmount();
  });

  it("대기 만료 후 복구는 실패 메시지를 자동 전송하지 않고 새 전송과 수동 재전송을 허용한다", async () => {
    const username = "cycle-after-timeout";
    const roomId = "cycle-after-timeout";
    const { result, rerender, unmount } = renderHook(
      ({ snapshotCycle }) => useChatSendQueue({ username, roomId, ready: true, failed: false, snapshotCycle }),
      { initialProps: { snapshotCycle: 0 } },
    );
    act(() => {
      chatSendQueue.disconnect();
      chatSendQueue.setReady(username, roomId, true, false);
      void result.current.sendText("expired");
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
    expect(result.current.pendingMessages[0]?.state).toBe("failed");
    act(() => { chatSendQueue.connected(); });
    await act(async () => { rerender({ snapshotCycle: 1 }); });
    expect(mocks.sendText).not.toHaveBeenCalled();
    const failed = result.current.pendingMessages[0];
    await act(async () => { await result.current.sendText("new"); });
    expect(mocks.sendText).toHaveBeenCalledTimes(1);
    expect(mocks.sendText).toHaveBeenNthCalledWith(1, roomId, expect.objectContaining({ content: "new" }), expect.any(AbortSignal));
    if (!failed) throw new Error("실패 메시지가 필요합니다.");
    await act(async () => { result.current.retry(failed); });
    expect(mocks.sendText).toHaveBeenCalledTimes(2);
    expect(mocks.sendText).toHaveBeenNthCalledWith(2, roomId, expect.objectContaining({ content: "expired" }), expect.any(AbortSignal));
    unmount();
  });
});
