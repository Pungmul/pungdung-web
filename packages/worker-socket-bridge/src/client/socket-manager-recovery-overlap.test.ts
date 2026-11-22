import { describe, expect, it } from "vitest";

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
