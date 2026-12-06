import type { CommandEnvelope, ResponseEnvelope } from "@pungdung/worker-socket-bridge/protocol";
import type { SocketRuntime } from "@pungdung/worker-socket-bridge/runtime";

import {
  type ChatRecoveryTraceEvent,
  recordChatRecoveryEvent,
} from "./chat-recovery-trace";

function readStringField(data: unknown, key: string): string | null {
  if (!data || typeof data !== "object" || !(key in data)) return null;
  const value = (data as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

function readGeneration(data: unknown): number | null {
  if (!data || typeof data !== "object" || !("transportGeneration" in data)) return null;
  const generation = (data as { transportGeneration?: unknown }).transportGeneration;
  return typeof generation === "number" ? generation : null;
}

function isSubscribedState(data: unknown): boolean {
  return readStringField(data, "status") === "subscribed";
}

function recordResponse(
  response: ResponseEnvelope,
  record: (event: ChatRecoveryTraceEvent) => void,
) {
  if (response.type === "CONNECTED" || response.type === "CONNECTION_STATE") {
    const isConnected = response.type === "CONNECTED"
      ? true
      : Boolean(
          response.data &&
            typeof response.data === "object" &&
            "isConnected" in response.data &&
            (response.data as { isConnected?: unknown }).isConnected,
        );
    record({
      kind: "socket.connection",
      detail: {
        command: null,
        phase: response.type === "CONNECTED" ? "connected" : readStringField(response.data, "phase"),
        isConnected,
        generation: readGeneration(response.data),
      },
    });
  }

  if (
    response.type === "SUBSCRIBED" ||
    (response.type === "SUBSCRIPTION_STATE" && isSubscribedState(response.data))
  ) {
    record({
      kind: "socket.subscribe.receipt",
      detail: {
        topic: readStringField(response.data, "topic"),
        generation: readGeneration(response.data),
        frame: response.type,
      },
    });
  }
}

export function observeChatRecoveryRuntime(
  runtime: SocketRuntime,
  record: (event: ChatRecoveryTraceEvent) => void = recordChatRecoveryEvent,
): SocketRuntime {
  return {
    mode: runtime.mode,
    dispatch(envelope: CommandEnvelope) {
      if (envelope.type === "SUBSCRIBE") {
        record({
          kind: "socket.subscribe.request",
          detail: { topic: readStringField(envelope.data, "topic") },
        });
      }
      if (envelope.type === "CONNECT" || envelope.type === "RECONNECT" || envelope.type === "DISCONNECT") {
        record({
          kind: "socket.connection",
          detail: {
            command: envelope.type,
            phase: null,
            isConnected: null,
            generation: null,
          },
        });
      }
      return runtime.dispatch(envelope);
    },
    setMessageHandler(next) {
      runtime.setMessageHandler((response) => {
        recordResponse(response, record);
        next(response);
      });
    },
    dispose() {
      runtime.dispose();
    },
  };
}
