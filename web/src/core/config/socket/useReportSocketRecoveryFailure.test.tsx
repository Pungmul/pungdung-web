import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: { phase: "connecting", error: undefined as string | undefined },
  topicReadiness: new Map<string, { status: string; error?: string }>(),
  listeners: new Set<() => void>(),
  captureException: vi.fn(),
  setTag: vi.fn(),
  setFingerprint: vi.fn(),
  setExtras: vi.fn(),
  setLevel: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  withScope: (callback: (scope: unknown) => void) => callback(mocks),
}));

vi.mock("@pungdung/worker-socket-bridge/react", () => {
  const manager = {
    getRuntimeMode: () => "dedicated",
    getSnapshot: () => ({ connection: mocks.state, topicReadiness: mocks.topicReadiness }),
    storeSubscribe: (listener: () => void) => {
      mocks.listeners.add(listener);
      return () => mocks.listeners.delete(listener);
    },
  };
  return { useSocketManager: () => manager };
});

import { useReportSocketRecoveryFailure } from "./useReportSocketRecoveryFailure";

describe("useReportSocketRecoveryFailure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listeners.clear();
    mocks.topicReadiness.clear();
    mocks.state = { phase: "connecting", error: undefined };
  });

  it("복구 단계와 구독 종류만 기록하고 토픽 식별자는 제외한다", () => {
    Object.assign(mocks.state, {
      phase: "failed",
      error: "socket-subscription-recovery-failed",
      recoveryFailure: { stage: "subscribe", cause: "timeout", attempts: 2 },
    });
    mocks.topicReadiness.set("/sub/chat/message/private-room", { status: "pending" });
    mocks.topicReadiness.set("/sub/chat/notification/private-user", { status: "error" });
    mocks.topicReadiness.set("/sub/lightning-meeting/search/private-school", { status: "subscribed" });
    const { unmount } = renderHook(useReportSocketRecoveryFailure);
    mocks.listeners.forEach((listener) => listener());
    expect(mocks.captureException).toHaveBeenCalledOnce();
    expect(mocks.setTag).toHaveBeenCalledWith("recovery_stage", "subscribe");
    expect(mocks.setTag).toHaveBeenCalledWith("recovery_cause", "timeout");
    expect(mocks.setExtras).toHaveBeenCalledWith(expect.objectContaining({
      recovery_attempts: 2,
      subscriptions: [
        { kind: "message", status: "pending" },
        { kind: "notification", status: "error" },
        { kind: "lightning-school", status: "subscribed" },
      ],
    }));
    expect(JSON.stringify(mocks.setExtras.mock.calls)).not.toContain("private-");
    unmount();
  });

  it("연결된 토픽의 연속 실패는 한 번 기록하고 성공 뒤 다시 기록한다", () => {
    Object.assign(mocks.state, { phase: "connected", isConnected: true });
    const { unmount } = renderHook(useReportSocketRecoveryFailure);
    const notify = (status: string) => {
      mocks.topicReadiness.set("/sub/chat/message/private-room", { status, error: "private timed out" });
      mocks.listeners.forEach((listener) => listener());
    };
    notify("error");
    notify("pending");
    notify("error");
    expect(mocks.captureException).toHaveBeenCalledOnce();
    expect(mocks.setTag).toHaveBeenCalledWith("recovery_stage", "subscribe");
    expect(mocks.setTag).toHaveBeenCalledWith("recovery_cause", "timeout");
    expect(JSON.stringify(mocks.setExtras.mock.calls)).not.toContain("private");
    notify("subscribed");
    notify("error");
    expect(mocks.captureException).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("reports each failure transition with runtime and device context", () => {
    const { unmount } = renderHook(() => useReportSocketRecoveryFailure());
    expect(mocks.captureException).not.toHaveBeenCalled();

    act(() => {
      mocks.state.phase = "failed";
      mocks.state.error = "worker-recovery-timeout";
      mocks.listeners.forEach((listener) => listener());
      mocks.listeners.forEach((listener) => listener());
      mocks.state.phase = "connected";
      mocks.state.error = undefined;
      mocks.listeners.forEach((listener) => listener());
    });

    expect(mocks.captureException).toHaveBeenCalledTimes(1);
    expect(mocks.setTag).toHaveBeenCalledWith("socket_runtime_current", "dedicated");
    expect(mocks.setTag).toHaveBeenCalledWith("report_class", "failure");
    expect(mocks.setFingerprint).toHaveBeenCalledWith(["socket", "worker-recovery-failed"]);
    expect(mocks.setExtras).toHaveBeenCalledWith(expect.objectContaining({ display_mode: "browser" }));

    act(() => {
      mocks.state.phase = "failed";
      mocks.state.error = "worker-recovery-timeout";
      mocks.listeners.forEach((listener) => listener());
    });
    expect(mocks.captureException).toHaveBeenCalledTimes(2);
    unmount();
    expect(mocks.listeners.size).toBe(0);
  });
});
