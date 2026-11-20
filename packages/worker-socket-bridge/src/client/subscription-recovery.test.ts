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
