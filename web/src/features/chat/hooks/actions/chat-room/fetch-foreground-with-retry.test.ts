import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchForegroundWithRetry } from "./fetch-foreground-with-retry";

afterEach(() => vi.useRealTimers());

describe("fetchForegroundWithRetry", () => {
  it("요청 실패 후 1, 2, 4, 8초 간격으로 재시도하고 마지막 실패를 알린다", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new Error("offline"));
    const onFailure = vi.fn();
    const result = fetchForegroundWithRetry({ fetch, onFailure, signal: new AbortController().signal });
    const rejected = expect(result).rejects.toThrow("offline");
    await vi.advanceTimersByTimeAsync(15_000);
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
});
