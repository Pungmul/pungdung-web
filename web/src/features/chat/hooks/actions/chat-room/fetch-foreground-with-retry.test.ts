import { afterEach, describe, expect, it, vi } from "vitest";

import { createChatHistoryTestControl } from "@/core/dev/chat-recovery-test/chat-history-test-control";
import { runChatHistoryTestRequest } from "@/core/dev/chat-recovery-test/run-chat-history-test-request";

import { fetchForegroundWithRetry } from "./fetch-foreground-with-retry";

afterEach(() => vi.useRealTimers());

describe("fetchForegroundWithRetry", () => {
  it("요청 실패 후 1, 2, 4, 8초 간격으로 재시도하고 마지막 실패를 알린다", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new Error("offline"));
    const onFailure = vi.fn();
    const result = fetchForegroundWithRetry({ fetch, onFailure, signal: new AbortController().signal });
    const rejected = expect(result).rejects.toThrow("offline");
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(3_999);
    expect(fetch).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(fetch).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(8_000);
    await rejected;
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(onFailure.mock.calls.map(([final]) => final)).toEqual([false, false, false, false, true]);
  });

  it("응답 없는 요청은 3초 후 실패하고 중단하면 재시도하지 않는다", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
    const onFailure = vi.fn();
    const controller = new AbortController();
    const result = fetchForegroundWithRetry({ fetch, onFailure, signal: controller.signal });
    const rejected = expect(result).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(onFailure).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0].aborted).toBe(true);
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("내역 보류는 서버 요청 전이라 3초 제한 뒤 해제하면 다음 주기가 실제 조회를 호출한다", async () => {
    vi.useFakeTimers();
    const control = createChatHistoryTestControl();
    const request = vi.fn().mockResolvedValue("page");
    const onFailure = vi.fn();
    control.setMode("hold");
    const result = fetchForegroundWithRetry({
      fetch: (signal) => runChatHistoryTestRequest({
        enabled: true,
        control,
        signal,
        detail: { roomId: "room-1", beforeId: null, size: 20 },
        request,
        successDetail: () => ({ messageCount: 0 }),
        record: () => {},
      }),
      onFailure,
      signal: new AbortController().signal,
    });

    await vi.advanceTimersByTimeAsync(3_000);
    expect(request).not.toHaveBeenCalled();
    expect(onFailure).toHaveBeenCalledWith(false);
    control.setMode("pass");
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toBe("page");
    expect(request).toHaveBeenCalledOnce();
  });

  it("재조회 중 성공하면 남은 간격의 요청을 보내지 않는다", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue("page");
    const onFailure = vi.fn();
    const result = fetchForegroundWithRetry({ fetch, onFailure, signal: new AbortController().signal });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toBe("page");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onFailure.mock.calls).toEqual([[false]]);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("조회 중에 신호를 끊으면 그 요청을 중단하고 재시도를 예약하지 않는다", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
    const onFailure = vi.fn();
    const controller = new AbortController();
    const result = fetchForegroundWithRetry({ fetch, onFailure, signal: controller.signal });
    const rejected = expect(result).rejects.toThrow("reconciliation cancelled");
    controller.abort();
    await rejected;
    expect(fetch.mock.calls[0]?.[0].aborted).toBe(true);
    expect(onFailure).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetch).toHaveBeenCalledOnce();
  });
});
