import { describe, expect, it, vi } from "vitest";
import type { ResponseEnvelope } from "@pungdung/worker-socket-bridge/protocol";
import type { SocketRuntime } from "@pungdung/worker-socket-bridge/runtime";
import { createSocketTestControl } from "./socketTestControl";

describe("테스트 소켓 차단", () => {
  it("연결을 종료하고 차단 중에는 새 런타임의 연결 명령도 전달하지 않는다", async () => {
    const control = createSocketTestControl();
    const responses: ResponseEnvelope[] = [];
    const createRuntime = (): SocketRuntime => ({ mode: "dedicated", dispatch: vi.fn(() => ({ cancelled: [] })), setMessageHandler: vi.fn(), dispose: vi.fn() });
    const first = createRuntime();
    const wrapped = control.wrapRuntime(first);
    wrapped.setMessageHandler((response) => responses.push(response));
    wrapped.dispatch({ type: "CONNECT", commandId: "first" });
    expect(first.dispatch).toHaveBeenCalledOnce();
    control.setBlocked(true);
    expect(first.dispose).toHaveBeenCalledOnce();
    expect(responses).toContainEqual({ type: "CONNECTION_STATE", data: { phase: "disconnected", isConnected: false } });
    const next = createRuntime();
    const nextWrapped = control.wrapRuntime(next);
    nextWrapped.setMessageHandler((response) => responses.push(response));
    nextWrapped.dispatch({ type: "RECONNECT", commandId: "blocked" });
    await Promise.resolve();
    expect(next.dispatch).not.toHaveBeenCalled();
    expect(responses).toContainEqual({ type: "ERROR", commandId: "blocked", error: "테스트 소켓 차단" });
    control.setBlocked(false);
    const recovered = createRuntime();
    const recoveredWrapped = control.wrapRuntime(recovered);
    recoveredWrapped.dispatch({ type: "RECONNECT", commandId: "recovered" });
    expect(recovered.dispatch).toHaveBeenCalledOnce();
    nextWrapped.dispose();
    recoveredWrapped.dispose();
  });
});

it("차단 후 기존 리스너를 보존하고 복구한 연결에서 메시지를 받는다", async () => {
  const { SocketManager } = await import("../../../../../packages/worker-socket-bridge/src/client/socket-manager");
  const control = createSocketTestControl();
  let emit: (response: ResponseEnvelope) => void = () => {};
  const socket = new SocketManager({
    fallbackChain: ["main-thread"],
    idleDisconnectMs: 0,
    wrapRuntime(runtime) {
      runtime.dispose();
      const fake: SocketRuntime = {
        mode: "main-thread",
        dispatch(command) {
          if (command.type === "CONNECT" || command.type === "RECONNECT") {
            queueMicrotask(() => emit({ type: "CONNECTED", ...(command.commandId ? { commandId: command.commandId } : {}) }));
          } else if (command.type === "SUBSCRIBE") {
            queueMicrotask(() => emit({ type: "SUBSCRIBED", ...(command.commandId ? { commandId: command.commandId } : {}), data: command.data }));
          } else if (command.type === "DISCONNECT") {
            queueMicrotask(() => emit({ type: "DISCONNECTED", ...(command.commandId ? { commandId: command.commandId } : {}) }));
          }
          return { cancelled: [] };
        },
        setMessageHandler(handler) { emit = handler; },
        dispose() {},
      };
      return control.wrapRuntime(fake);
    },
  });
  await socket.connect({ url: "https://example.test/ws" });
  const listener = vi.fn();
  await socket.subscribe("/sub/chat/room/1", listener);
  control.setBlocked(true);
  expect(socket.getConnectionStatus()).toBe(false);
  const blockedRecovery = socket.recoverConnection().catch(() => undefined);
  control.setBlocked(false);
  await socket.retryConnection();
  await blockedRecovery;
  emit({ type: "MESSAGE", data: { topic: "/sub/chat/room/1", message: "복구 후" } });
  expect(listener).toHaveBeenCalledWith("복구 후");
  await socket.disconnect();
});
