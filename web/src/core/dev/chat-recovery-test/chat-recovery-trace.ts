export const CHAT_RECOVERY_TRACE_LIMIT = 300;

export type ChatRecoveryTraceKind =
  | "socket.retry"
  | "socket.store"
  | "socket.connection"
  | "socket.subscribe.request"
  | "socket.subscribe.receipt"
  | "history.start"
  | "history.http"
  | "history.success"
  | "history.fail"
  | "buffer.hold"
  | "buffer.apply"
  | "read.request"
  | "send.request";

export type ChatRecoveryTraceDetail = Record<string, string | number | boolean | null>;

export type ChatRecoveryTraceEntry = {
  seq: number;
  at: number;
  kind: ChatRecoveryTraceKind;
  detail: ChatRecoveryTraceDetail;
};

export type ChatRecoveryTraceEvent = {
  kind: ChatRecoveryTraceKind;
  detail?: ChatRecoveryTraceDetail;
  at?: number;
};

export function createChatRecoveryTrace() {
  const entries: ChatRecoveryTraceEntry[] = [];
  let seq = 0;

  return {
    record(event: ChatRecoveryTraceEvent) {
      seq += 1;
      entries.push({
        seq,
        at: event.at ?? Date.now(),
        kind: event.kind,
        detail: { ...(event.detail ?? {}) },
      });
      if (entries.length > CHAT_RECOVERY_TRACE_LIMIT) {
        entries.splice(0, entries.length - CHAT_RECOVERY_TRACE_LIMIT);
      }
    },
    snapshot(): ChatRecoveryTraceEntry[] {
      return entries.map((entry) => ({ ...entry, detail: { ...entry.detail } }));
    },
    clear() {
      entries.length = 0;
    },
  };
}

export const chatRecoveryTrace = createChatRecoveryTrace();

export function recordChatRecoveryEvent(event: ChatRecoveryTraceEvent) {
  if (process.env.NEXT_PUBLIC_SOCKET_TEST !== "1") return;
  chatRecoveryTrace.record(event);
  console.info("[chat-recovery]", JSON.stringify(event));
}
