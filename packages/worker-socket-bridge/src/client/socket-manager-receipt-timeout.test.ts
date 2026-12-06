import { afterEach, describe, expect, it, vi } from "vitest";

import { SocketManager } from "./socket-manager";
import type { ConnectionStatusStore } from "./connection-status-store";
import type { SocketSubscriptions } from "./socket-subscriptions";
import type { SocketConnectionLifecycle } from "./socket-connection";

describe("socket receipt timeout", () => {
  afterEach(() => vi.useRealTimers());

  it("어떤 토픽이든 구독 확인이 3초 동안 오지 않으면 새 연결로 복구한다", async () => {
    vi.useFakeTimers();
    const socket = new SocketManager({ idleDisconnectMs: 0 });
    const subscriptions: SocketSubscriptions = Reflect.get(socket, "subscriptions");
    const status: ConnectionStatusStore = Reflect.get(socket, "connectionStatusStore");
    const recover = vi.spyOn(socket, "recoverConnection").mockResolvedValue(undefined);
    subscriptions.addListener("/sub/any-topic", () => {});
    subscriptions.markTopicPending("/sub/any-topic");
    status.update({ phase: "connected", isConnected: true });
    await vi.advanceTimersByTimeAsync(2_999);
    expect(recover).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(recover).toHaveBeenCalledExactlyOnceWith(undefined, 1);
  });

  it("RECEIPT를 받은 구독은 제한 시간이 지나도 재연결하지 않는다", async () => {
    vi.useFakeTimers();
    const socket = new SocketManager({ idleDisconnectMs: 0 });
    const subscriptions: SocketSubscriptions = Reflect.get(socket, "subscriptions");
    const status: ConnectionStatusStore = Reflect.get(socket, "connectionStatusStore");
    const recover = vi.spyOn(socket, "recoverConnection").mockResolvedValue(undefined);
    subscriptions.addListener("/sub/any-topic", () => {});
    subscriptions.markTopicPending("/sub/any-topic");
    status.update({ phase: "connected", isConnected: true });
    subscriptions.markTopicSubscribed("/sub/any-topic");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(recover).not.toHaveBeenCalled();
  });

  it("대기 중 마지막 리스너가 나간 토픽은 복구하지 않는다", async () => {
    vi.useFakeTimers();
    const socket = new SocketManager({ idleDisconnectMs: 0 });
    const subscriptions: SocketSubscriptions = Reflect.get(socket, "subscriptions");
    const status: ConnectionStatusStore = Reflect.get(socket, "connectionStatusStore");
    const recover = vi.spyOn(socket, "recoverConnection").mockResolvedValue(undefined);
    const listener = () => {};
    subscriptions.addListener("/sub/any-topic", listener);
    subscriptions.markTopicPending("/sub/any-topic");
    status.update({ phase: "connected", isConnected: true });
    subscriptions.removeListener("/sub/any-topic", listener);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(recover).not.toHaveBeenCalled();
  });

  it("워커를 교체한 뒤에도 구독 확인과 재시도를 수행한다", async () => {
    const socket = new SocketManager({ idleDisconnectMs: 0 });
    const connection: SocketConnectionLifecycle = Reflect.get(socket, "connection");
    const recreate = vi.spyOn(connection, "recreateRuntime").mockImplementation(() => {});
    const recover = vi.spyOn(socket, "recoverConnection").mockResolvedValue(undefined);
    const config = { url: "https://example.com" };
    await socket.forceRecreateRuntime(config);
    expect(recreate).toHaveBeenCalledWith(config);
    expect(recover).toHaveBeenCalledWith(config);
  });
});
