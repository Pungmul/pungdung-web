import { afterEach, describe, expect, it, vi } from "vitest";

import { runSubscriptionRecovery } from "./subscription-recovery";

describe("runSubscriptionRecovery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops after the first successful attempt and does not open another connection", async () => {
    vi.useFakeTimers();
    const attempt = vi.fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("timed out"))
      .mockResolvedValueOnce(undefined);

    const recovery = runSubscriptionRecovery({
      timeoutMs: 3_000,
      attempt,
    });
    await vi.runAllTimersAsync();
    await expect(recovery).resolves.toBeUndefined();
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("중단되면 3초를 기다리지 않고 종료하며 재시도하지 않는다", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const attempt = vi.fn(() => new Promise<void>(() => {}));
    const recovery = runSubscriptionRecovery({ attempt, signal: controller.signal });
    const rejected = expect(recovery).rejects.toThrow("socket recovery cancelled");
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(6_000);
    expect(attempt).toHaveBeenCalledOnce();
  });

  it("fails once both 3 second attempts fail", async () => {
    const attempt = vi.fn(
      () => new Promise<void>((_resolve, reject) => {
        setTimeout(() => reject(new Error("still pending")), 3_000);
      })
    );
    vi.useFakeTimers();
    const recovery = runSubscriptionRecovery({ attempt });
    const assertion = expect(recovery).rejects.toThrow("still pending");
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.advanceTimersByTimeAsync(3_000);
    await assertion;
    expect(attempt).toHaveBeenCalledTimes(2);
  });
});
