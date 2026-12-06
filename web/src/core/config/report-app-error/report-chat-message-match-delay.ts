import * as Sentry from "@sentry/nextjs";

export function reportChatMessageMatchDelay(details: { chatType: "TEXT" | "IMAGE"; recoveryReady: boolean }) {
  Sentry.withScope((scope) => {
    scope.setLevel("warning");
    scope.setTag("report_class", "failure");
    scope.setTag("feature", "chat");
    scope.setTag("component", "message-confirmation");
    scope.setFingerprint(["chat", "message-confirmation-delayed"]);
    scope.setTag("chat_type", details.chatType);
    scope.setTag("recovery_ready", String(details.recoveryReady));
    scope.setTag("socket_connected", "true");
    scope.setTag("foreground", "true");
    scope.setExtra("wait_ms", 10_000);
    Sentry.captureMessage("Chat message confirmation delayed", "warning");
  });
}
