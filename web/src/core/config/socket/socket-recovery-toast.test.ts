import { describe, expect, it } from "vitest";

import {
  nextSocketRecoveryToastState,
  SOCKET_SUBSCRIPTION_RECOVERY_FAILED,
} from "./socket-recovery-toast";

describe("nextSocketRecoveryToastState", () => {
  it("shows one toast for a failed recovery and allows another after reconnect", () => {
    const first = nextSocketRecoveryToastState({
      phase: "failed",
      error: SOCKET_SUBSCRIPTION_RECOVERY_FAILED,
      alreadyShown: false,
    });
    const duplicate = nextSocketRecoveryToastState({
      phase: "failed",
      error: SOCKET_SUBSCRIPTION_RECOVERY_FAILED,
      alreadyShown: first.alreadyShown,
    });
    const recovered = nextSocketRecoveryToastState({
      phase: "connected",
      alreadyShown: duplicate.alreadyShown,
    });
    const nextFailure = nextSocketRecoveryToastState({
      phase: "failed",
      error: SOCKET_SUBSCRIPTION_RECOVERY_FAILED,
      alreadyShown: recovered.alreadyShown,
    });

    expect(first.show).toBe(true);
    expect(duplicate.show).toBe(false);
    expect(nextFailure.show).toBe(true);
  });

  it("does not toast for a different failure", () => {
    expect(
      nextSocketRecoveryToastState({
        phase: "failed",
        error: "worker-recovery-timeout",
        alreadyShown: false,
      }).show
    ).toBe(false);
  });
});
