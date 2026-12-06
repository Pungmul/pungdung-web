import { describe, expect, it, vi } from "vitest";

import type { SocketConfig, SocketConnectionStatus } from "../protocol";
import type { SocketRuntime } from "../runtime";
import { createSocketRuntimeWithFallback } from "../runtime";
import { SocketConnectionLifecycle } from "./socket-connection";

vi.mock("../runtime", async () => {
  const actual = await vi.importActual("../runtime");
  return {
    ...actual,
    createSocketRuntimeWithFallback: vi.fn(),
  };
});

function createRuntimeStub(mode: SocketRuntime["mode"] = "main-thread"): SocketRuntime {
  return {
    mode,
    dispatch: vi.fn(() => ({ cancelled: [] })),
    setMessageHandler: vi.fn(),
    dispose: vi.fn(),
  };
}

function createControllerStub(runtime: SocketRuntime) {
  let fallbackCallCount = 0;
  return {
    runtime,
    tryNextRuntime: vi.fn(() => {
      fallbackCallCount += 1;
      if (fallbackCallCount >= 3) {
        return null;
      }
      return createRuntimeStub("main-thread");
    }),
  };
}

describe("SocketConnectionLifecycle", () => {
  it("connect 실패를 호출자에게 reject로 전파하고 이후 재시도가 가능하다", async () => {
    type LifecycleDeps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const mockedCreateRuntimeWithFallback = vi.mocked(createSocketRuntimeWithFallback);
    mockedCreateRuntimeWithFallback.mockImplementation(
      () =>
        createControllerStub(createRuntimeStub("main-thread")) as unknown as ReturnType<
          typeof createSocketRuntimeWithFallback
        >
    );

    let connectionStatus: SocketConnectionStatus = {
      phase: "idle",
      isConnected: false,
    };
    let connectFailuresRemaining = 3;
    const invokeCommand = vi.fn<LifecycleDeps["invokeCommand"]>(
      async (command: "CONNECT" | "SUBSCRIBE", _payload: SocketConfig | { topic: string }) => {
        if (command === "CONNECT" && connectFailuresRemaining > 0) {
          connectFailuresRemaining -= 1;
          throw new Error("connect failed");
        }
        return undefined;
      }
    );

    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {},
      invokeCommand,
      postDisconnect: vi.fn(),
      rejectAllPendingRpc: vi.fn(),
      getPendingRpcSize: () => 0,
      getConnectionStatus: () => connectionStatus,
      setConnectionStatusSilently: (status) => {
        connectionStatus = status;
      },
      updateConnectionStatus: (status) => {
        connectionStatus = status;
      },
      subscriptions: {
        getActiveTopics: () => [],
        markTopicPending: vi.fn(),
        flushMessageBuffer: vi.fn(),
        getListenerTopicSize: () => 0,
        clearAll: vi.fn(),
      } as unknown as LifecycleDeps["subscriptions"],
      probe: {
        probeConnectionAlive: vi.fn().mockResolvedValue(false),
        markProbeHealthyNow: vi.fn(),
        resetActivity: vi.fn(),
        invalidateTransportProbeCache: vi.fn(),
      } as unknown as LifecycleDeps["probe"],
      topicBufferClear: vi.fn(),
      onStateChanged: vi.fn(),
      onRuntimeReady: vi.fn(),
    });

    await expect(
      lifecycle.connect(
        { url: "ws://localhost:8080", headers: {} },
        { skipConnectedProbe: true }
      )
    ).rejects.toThrow("connect failed");

    await expect(
      lifecycle.connect(
        { url: "ws://localhost:8080", headers: {} },
        { skipConnectedProbe: true }
      )
    ).resolves.toBeUndefined();
  });
  it("replaces a worker even while CONNECT is pending", async () => {
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const firstRuntime = createRuntimeStub("dedicated");
    const secondRuntime = createRuntimeStub("dedicated");
    vi.mocked(createSocketRuntimeWithFallback)
      .mockReturnValueOnce(createControllerStub(firstRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>)
      .mockReturnValueOnce(createControllerStub(secondRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>);
    let finishFirst!: () => void;
    const invokeCommand = vi.fn<Deps["invokeCommand"]>()
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = () => resolve(undefined); }))
      .mockResolvedValue(undefined);
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand,
      postDisconnect: vi.fn(), rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "connecting", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus: vi.fn(),
      subscriptions: { getActiveTopics: () => [], markTopicPending: vi.fn(), flushMessageBuffer: vi.fn() } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn(), markProbeHealthyNow: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    const config = { url: "https://example.com" };
    const first = lifecycle.connect(config);
    const firstResult = expect(first).rejects.toThrow("Socket runtime replaced");
    await lifecycle.forceRecreateRuntime(config);
    expect(firstRuntime.dispose).toHaveBeenCalledOnce();
    finishFirst();
    await firstResult;
    expect(lifecycle.getRuntime()).toBe(secondRuntime);
  });

  it.each(["connect", "ensureConnected", "forceReconnect"] as const)("keeps %s when a previous disconnect finishes late", async (method) => {
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const firstRuntime = createRuntimeStub("dedicated");
    const secondRuntime = createRuntimeStub("dedicated");
    vi.mocked(createSocketRuntimeWithFallback)
      .mockReturnValueOnce(createControllerStub(firstRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>)
      .mockReturnValueOnce(createControllerStub(secondRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>);
    let finishDisconnect!: () => void;
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand: vi.fn().mockResolvedValue(undefined),
      postDisconnect: () => new Promise((resolve) => { finishDisconnect = resolve; }),
      rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "disconnected", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus: vi.fn(),
      subscriptions: { getActiveTopics: () => [], markTopicPending: vi.fn(), flushMessageBuffer: vi.fn() } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn(), markProbeHealthyNow: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    const config = { url: "https://example.com" };
    await lifecycle.connect(config);
    const disconnect = lifecycle.disconnect();
    await lifecycle[method](config);
    finishDisconnect();
    await disconnect;
    expect(lifecycle.getRuntime()).toBe(secondRuntime);
    expect(secondRuntime.dispose).not.toHaveBeenCalled();
  });

  it("일반 연결 종료 후에도 로그아웃은 공유 워커에 강제 종료를 전달한다", async () => {
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const firstRuntime = createRuntimeStub("shared");
    const logoutRuntime = createRuntimeStub("shared");
    vi.mocked(createSocketRuntimeWithFallback)
      .mockReturnValueOnce(createControllerStub(firstRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>)
      .mockReturnValueOnce(createControllerStub(logoutRuntime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>);
    const postDisconnect = vi.fn().mockResolvedValue(undefined);
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand: vi.fn().mockResolvedValue(undefined),
      postDisconnect, rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "disconnected", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus: vi.fn(),
      subscriptions: { getActiveTopics: () => [], clearAll: vi.fn() } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn(), markProbeHealthyNow: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    await lifecycle.connect({ url: "https://example.com" });
    await lifecycle.disconnect();
    await lifecycle.disconnect(true);
    expect(postDisconnect).toHaveBeenLastCalledWith(true);
    expect(logoutRuntime.dispose).toHaveBeenCalledOnce();
  });

  it("직접 로그아웃 화면을 열어도 공유 워커에 종료 요청을 보낸다", async () => {
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const runtime = createRuntimeStub("shared");
    vi.mocked(createSocketRuntimeWithFallback).mockReturnValueOnce(
      createControllerStub(runtime) as unknown as ReturnType<typeof createSocketRuntimeWithFallback>
    );
    const postDisconnect = vi.fn().mockResolvedValue(undefined);
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand: vi.fn(), postDisconnect,
      rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "disconnected", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus: vi.fn(),
      subscriptions: { clearAll: vi.fn() } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    await lifecycle.disconnect(true, { url: "https://example.com" });
    expect(postDisconnect).toHaveBeenCalledWith(true);
    expect(runtime.dispose).toHaveBeenCalledOnce();
  });

  it("종료 대기에는 우회하지 않고 새 공유 런타임으로 재시도한다", async () => {
    vi.useFakeTimers();
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const runtime = createRuntimeStub("shared");
    const controller = createControllerStub(runtime);
    vi.mocked(createSocketRuntimeWithFallback).mockReset().mockReturnValue(controller as unknown as ReturnType<typeof createSocketRuntimeWithFallback>);
    const updateConnectionStatus = vi.fn();
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand: vi.fn().mockRejectedValueOnce(new Error("socket-close-pending")).mockResolvedValue(undefined),
      postDisconnect: vi.fn(), rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "disconnected", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus,
      subscriptions: { getActiveTopics: () => [] } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn(), markProbeHealthyNow: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    const connecting = lifecycle.connect({ url: "https://example.com" });
    await vi.advanceTimersByTimeAsync(3_500);
    await expect(connecting).resolves.toBeUndefined();
    expect(controller.tryNextRuntime).not.toHaveBeenCalled();
    expect(createSocketRuntimeWithFallback).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("종료 대기가 계속되면 재시도 후 실패 상태로 남긴다", async () => {
    vi.useFakeTimers();
    type Deps = ConstructorParameters<typeof SocketConnectionLifecycle>[0];
    const controller = createControllerStub(createRuntimeStub("shared"));
    vi.mocked(createSocketRuntimeWithFallback).mockReset().mockReturnValue(controller as unknown as ReturnType<typeof createSocketRuntimeWithFallback>);
    const updateConnectionStatus = vi.fn();
    const lifecycle = new SocketConnectionLifecycle({
      managerOptions: {}, invokeCommand: vi.fn().mockRejectedValue(new Error("socket-close-pending")),
      postDisconnect: vi.fn(), rejectAllPendingRpc: vi.fn(), getPendingRpcSize: () => 0,
      getConnectionStatus: () => ({ phase: "disconnected", isConnected: false }),
      setConnectionStatusSilently: vi.fn(), updateConnectionStatus,
      subscriptions: { getActiveTopics: () => [] } as unknown as Deps["subscriptions"],
      probe: { resetActivity: vi.fn(), invalidateTransportProbeCache: vi.fn() } as unknown as Deps["probe"],
      topicBufferClear: vi.fn(), onStateChanged: vi.fn(), onRuntimeReady: vi.fn(),
    });
    const result = expect(lifecycle.connect({ url: "https://example.com" })).rejects.toThrow("socket-close-pending");
    await vi.advanceTimersByTimeAsync(7_000);
    await result;
    expect(controller.tryNextRuntime).not.toHaveBeenCalled();
    expect(updateConnectionStatus).toHaveBeenLastCalledWith(expect.objectContaining({ phase: "failed" }));
    vi.useRealTimers();
  });

});
