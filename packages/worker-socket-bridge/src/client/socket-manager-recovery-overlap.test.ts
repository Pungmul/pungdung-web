import { describe, expect, it, vi } from "vitest";

import { SocketManager } from "./socket-manager";
import type { ResponseEnvelope } from "../protocol";
import type { SocketRuntime } from "../runtime";

describe("소켓 복구 중 강제 복구", () => {
  it("기존 복구를 중단하고 새 런타임에서 연결과 구독을 확인한다", async () => {
    const commands: Array<{ runtime: number; type: string }> = [];
    let runtimeCount = 0;
    const socket = new SocketManager({
      fallbackChain: ["main-thread"], idleDisconnectMs: 0,
      wrapRuntime(runtime) {
        runtime.dispose();
        const id = ++runtimeCount;
        let emit: ((response: ResponseEnvelope) => void) | undefined;
        const fake: SocketRuntime = {
          mode: "main-thread",
          dispatch(command) {
            commands.push({ runtime: id, type: command.type });
            if (command.commandId && (command.type === "CONNECT" || (command.type === "RECONNECT" && id > 1))) {
              const commandId = command.commandId;
              queueMicrotask(() => emit?.({ type: "CONNECTED", commandId }));
            }
            if (command.type === "DISCONNECT" && command.commandId) {
              const commandId = command.commandId;
              queueMicrotask(() => emit?.({ type: "DISCONNECTED", commandId }));
            }
            if (command.type === "SUBSCRIBE" && command.commandId) {
              const commandId = command.commandId;
              queueMicrotask(() => emit?.({ type: "SUBSCRIBED", commandId, data: command.data }));
            }
            return { cancelled: [] };
          },
          setMessageHandler(handler) { emit = handler; },
          dispose() {},
        };
        return fake;
      },
    });
    const config = { url: "https://example.test/ws" };
    await socket.connect(config);
    await socket.subscribe("/sub/chat/room/1", () => {});
    const previous = socket.recoverConnection(config, 1).then(() => "success", () => "cancelled");
    const current = socket.forceRecreateRuntime(config);
    const currentResult = expect(current).resolves.toBeUndefined();

    expect(await previous).toBe("cancelled");
    await currentResult;
    expect(commands.filter((command) => command.type === "RECONNECT")).toEqual([
      { runtime: 1, type: "RECONNECT" },
      { runtime: 2, type: "RECONNECT" },
    ]);
    expect(commands.filter((command) => command.runtime === 2 && command.type === "SUBSCRIBE")).toHaveLength(1);
    expect(socket.getConnectionStatus()).toBe(true);
    await socket.disconnect();
  });
});

async function connectWithoutReconnectResponse() {
  const commands: string[] = [];
  let emit: ((response: ResponseEnvelope) => void) | undefined;
  const socket = new SocketManager({
    fallbackChain: ["main-thread"], idleDisconnectMs: 0,
    wrapRuntime(runtime) {
      runtime.dispose();
      return {
        mode: "main-thread",
        dispatch(command) {
          commands.push(command.type);
          if (command.commandId && (command.type === "CONNECT" || command.type === "DISCONNECT")) {
            const commandId = command.commandId;
            const type = command.type === "CONNECT" ? "CONNECTED" : "DISCONNECTED";
            queueMicrotask(() => emit?.({ type, commandId }));
          }
          return { cancelled: [] };
        },
        setMessageHandler(handler) { emit = handler; },
        dispose() {},
      };
    },
  });
  const config = { url: "https://example.test/ws" };
  await socket.connect(config);
  return { socket, commands, config };
}

it("disconnect during recovery cancels retries and leaves the socket disconnected", async () => {
  const { socket, commands, config } = await connectWithoutReconnectResponse();
  const recovery = socket.recoverConnection(config).then(() => "success", () => "cancelled");
  await socket.disconnect();
  expect(await recovery).toBe("cancelled");
  expect(socket.getConnectionStatus()).toBe(false);
  expect(commands.filter((command) => command === "RECONNECT")).toHaveLength(1);
});

it("ignores a worker probe that finishes after disconnect", async () => {
  const { socket } = await connectWithoutReconnectResponse();
  let finish!: (alive: boolean) => void;
  vi.spyOn(socket, "probeWorkerAlive").mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const probe = socket.ensureWorkerAlive();
  await socket.disconnect();
  finish(false);
  await probe;
  expect(socket.getRuntimeMode()).toBeNull();
});

it("does not report a cancelled manual retry as a failure after disconnect", async () => {
  const { socket } = await connectWithoutReconnectResponse();
  const report = vi.spyOn(socket, "markRecoveryFailed");
  const retry = socket.retryConnection().catch(() => undefined);
  await socket.disconnect();
  await retry;
  expect(report).not.toHaveBeenCalled();
  expect(socket.getSnapshot().connection.phase).toBe("disconnected");
});

it("failed disconnect still disposes the runtime and clears connection state", async () => {
  let emit: ((response: ResponseEnvelope) => void) | undefined;
  const dispose = vi.fn();
  const socket = new SocketManager({
    fallbackChain: ["main-thread"], idleDisconnectMs: 0,
    wrapRuntime(runtime) {
      runtime.dispose();
      return {
        mode: "main-thread",
        dispatch(command) {
          if (command.commandId && command.type === "CONNECT") {
            const commandId = command.commandId;
            queueMicrotask(() => emit?.({ type: "CONNECTED", commandId }));
          }
          if (command.commandId && command.type === "DISCONNECT") {
            const commandId = command.commandId;
            queueMicrotask(() => emit?.({ type: "ERROR", commandId, error: "disconnect failed" }));
          }
          return { cancelled: [] };
        },
        setMessageHandler(handler) { emit = handler; },
        dispose,
      };
    },
  });
  await socket.connect({ url: "https://example.test/ws" });
  await expect(socket.disconnect()).rejects.toThrow();
  expect(dispose).toHaveBeenCalledOnce();
  expect(socket.getConnectionStatus()).toBe(false);
});

it("새 런타임의 낮은 연결 세대는 수용하고 이전 런타임의 늦은 이벤트는 무시한다", async () => {
  const handlers: Array<(response: ResponseEnvelope) => void> = [];
  let runtimeCount = 0;
  const onMessage = vi.fn();
  const socket = new SocketManager({
    fallbackChain: ["main-thread"], idleDisconnectMs: 0,
    wrapRuntime(runtime) {
      runtime.dispose();
      const index = runtimeCount++;
      const transportGeneration = index === 0 ? 2 : 1;
      return {
        mode: "main-thread",
        dispatch(command) {
          if (command.commandId && ["CONNECT", "RECONNECT", "SUBSCRIBE", "DISCONNECT"].includes(command.type)) {
            const type = command.type === "SUBSCRIBE" ? "SUBSCRIBED" : command.type === "DISCONNECT" ? "DISCONNECTED" : "CONNECTED";
            const data = command.type === "SUBSCRIBE" ? { ...command.data as object, transportGeneration } : { transportGeneration };
            queueMicrotask(() => handlers[index]?.({ type, commandId: command.commandId, data }));
          }
          return { cancelled: [] };
        },
        setMessageHandler(handler) { handlers[index] = handler; },
        dispose() {},
      };
    },
  });
  const config = { url: "https://example.test/ws" };
  await socket.connect(config);
  await socket.subscribe("/topic/test", onMessage);
  await socket.forceRecreateRuntime(config);
  expect(socket.getConnectionStatus()).toBe(true);
  expect(socket.getTopicStatus("/topic/test")).toBe("subscribed");
  handlers[0]?.({ type: "CONNECTION_STATE", data: { transportGeneration: 99, phase: "failed", isConnected: false } });
  handlers[0]?.({ type: "MESSAGE", data: { topic: "/topic/test", message: "old" } });
  expect(socket.getConnectionStatus()).toBe(true);
  expect(onMessage).not.toHaveBeenCalled();
  await socket.disconnect();
});

it.each(["reconnect", "subscribe"])("연결 시간 초과와 개별 구독 시간 초과를 구분한다 (%s)", async (stage: string) => {
  vi.useFakeTimers();
  let emit: ((response: ResponseEnvelope) => void) | undefined;
  let recovering = false;
  const socket = new SocketManager({
    fallbackChain: ["main-thread"], idleDisconnectMs: 0,
    wrapRuntime(runtime) {
      runtime.dispose();
      return {
        mode: "main-thread",
        dispatch({ commandId, type, data }) {
          if (commandId) {
            if (type === "PING") {
              queueMicrotask(() => emit?.({
                type: "PONG", commandId,
                data: { isConnected: true, isStompConnected: true, isWebSocketOpen: true, webSocketReadyState: 1 },
              }));
            }
            if (type === "RECONNECT") recovering = true;
            if (type === "CONNECT" || (type === "RECONNECT" && stage === "subscribe")) {
              queueMicrotask(() => emit?.({ type: "CONNECTED", commandId }));
            } else if (type === "SUBSCRIBE" && !recovering) {
              queueMicrotask(() => emit?.({ type: "SUBSCRIBED", commandId, data }));
            } else if (type === "DISCONNECT") {
              queueMicrotask(() => emit?.({ type: "DISCONNECTED", commandId }));
            }
          }
          return { cancelled: [] };
        },
        setMessageHandler(handler) { emit = handler; },
        dispose() {},
      };
    },
  });
  try {
    const config = { url: "https://example.test/ws" };
    await socket.connect(config);
    await socket.subscribe("/sub/chat/message/1", () => {});
    const recovery = socket.recoverConnection(config);
    if (stage === "subscribe") {
      await vi.advanceTimersByTimeAsync(3_001);
      await recovery;
      expect(socket.getConnectionStatus()).toBe(true);
      expect(socket.getTopicStatus("/sub/chat/message/1")).toBe("error");
    } else {
      const failed = expect(recovery).rejects.toThrow("timed out");
      await vi.advanceTimersByTimeAsync(6_000);
      await failed;
      expect(socket.getSnapshot().connection.recoveryFailure).toEqual({
        stage, cause: "timeout", attempts: 2,
      });
    }
    await socket.disconnect();
  } finally {
    vi.useRealTimers();
  }
});
