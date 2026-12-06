import { describe, expect, it, vi } from "vitest";

import type { ResponseEnvelope } from "@pungdung/worker-socket-bridge/protocol";
import type { SocketRuntime } from "@pungdung/worker-socket-bridge/runtime";

import { createSocketTestControl } from "@/core/config/socket/socketTestControl";

import { observeChatRecoveryRuntime } from "./observe-chat-recovery-runtime";
import type { ChatRecoveryTraceEvent } from "./chat-recovery-trace";

function createRuntime(): SocketRuntime & {
  handler: ((response: ResponseEnvelope) => void) | undefined;
} {
  const runtime = {
    mode: "dedicated" as const,
    handler: undefined as ((response: ResponseEnvelope) => void) | undefined,
    dispatch: vi.fn(() => ({ cancelled: [] })),
    setMessageHandler(next: (response: ResponseEnvelope) => void) {
      runtime.handler = next;
    },
    dispose: vi.fn(),
  };
  return runtime;
}

describe("채팅 복구 소켓 관찰", () => {
  it("구독 요청과 RECEIPT의 세대만 기록하고 메시지 본문은 남기지 않는다", () => {
    const events: ChatRecoveryTraceEvent[] = [];
    const runtime = createRuntime();
    const wrapped = observeChatRecoveryRuntime(runtime, (event) => events.push(event));
    wrapped.setMessageHandler(() => {});
    wrapped.dispatch({ type: "SUBSCRIBE", data: { topic: "/sub/chat/message/room-1" } });
    runtime.handler?.({
      type: "SUBSCRIBED",
      data: { topic: "/sub/chat/message/room-1", transportGeneration: 4 },
    });
    runtime.handler?.({
      type: "MESSAGE",
      data: { topic: "/sub/chat/message/room-1", message: { content: "secret-body" } },
    });

    expect(events.map((event) => event.kind)).toEqual([
      "socket.subscribe.request",
      "socket.subscribe.receipt",
    ]);
    expect(events[1]?.detail).toMatchObject({ generation: 4, topic: "/sub/chat/message/room-1" });
    expect(JSON.stringify(events)).not.toContain("secret-body");
  });

  it("연결 응답의 세대와 상태를 기록하고 오류 문구는 남기지 않는다", () => {
    const events: ChatRecoveryTraceEvent[] = [];
    const runtime = createRuntime();
    const wrapped = observeChatRecoveryRuntime(runtime, (event) => events.push(event));
    wrapped.setMessageHandler(() => {});
    wrapped.dispatch({ type: "RECONNECT" });
    runtime.handler?.({
      type: "CONNECTION_STATE",
      data: {
        phase: "disconnected",
        isConnected: false,
        error: "access-token-secret",
        transportGeneration: 2,
      },
    });

    expect(events.map((event) => event.kind)).toEqual(["socket.connection", "socket.connection"]);
    expect(events[1]?.detail).toEqual({
      command: null,
      phase: "disconnected",
      isConnected: false,
      generation: 2,
    });
    expect(JSON.stringify(events)).not.toContain("access-token-secret");
  });

  it("소켓 차단 중에도 구독 요청은 기록하고 런타임에는 전달하지 않는다", async () => {
    const events: ChatRecoveryTraceEvent[] = [];
    const runtime = createRuntime();
    const control = createSocketTestControl();
    control.setBlocked(true);
    const wrapped = observeChatRecoveryRuntime(
      control.wrapRuntime(runtime),
      (event) => events.push(event),
    );
    wrapped.setMessageHandler(() => {});
    wrapped.dispatch({
      type: "SUBSCRIBE",
      commandId: "blocked",
      data: { topic: "/sub/chat/message/room-1" },
    });
    await Promise.resolve();

    expect(runtime.dispatch).not.toHaveBeenCalled();
    expect(events.map((event) => event.kind)).toEqual(["socket.subscribe.request"]);
    expect(JSON.stringify(events)).not.toContain("테스트 소켓 차단");
  });
});
