import { expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  setLevel: vi.fn(), setTag: vi.fn(), setExtra: vi.fn(), setFingerprint: vi.fn(), captureMessage: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({
  withScope: (callback: (scope: typeof sentry) => void) => callback(sentry),
  captureMessage: sentry.captureMessage,
}));
import { reportChatMessageMatchDelay } from "./report-chat-message-match-delay";

it("reports a warning accepted by the existing Sentry filter without message content", () => {
  reportChatMessageMatchDelay({ chatType: "IMAGE", recoveryReady: false });
  expect(sentry.setTag).toHaveBeenCalledWith("report_class", "failure");
  expect(sentry.setTag).toHaveBeenCalledWith("chat_type", "IMAGE");
  expect(sentry.setTag).toHaveBeenCalledWith("recovery_ready", "false");
  expect(sentry.setExtra).toHaveBeenCalledOnce();
  expect(sentry.setExtra).toHaveBeenCalledWith("wait_ms", 10_000);
  expect(sentry.captureMessage).toHaveBeenCalledWith("Chat message confirmation delayed", "warning");
});
