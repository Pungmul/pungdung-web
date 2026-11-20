import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  sockJsCtor: vi.fn(),
  sockJsInstances: [] as Array<{ readyState: number }>,
  clientInstances: [] as Array<{
    connected: boolean;
    activate: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
    subscribe: ReturnType<typeof vi.fn>;
    watchForReceipt: ReturnType<typeof vi.fn>;
    publish: ReturnType<typeof vi.fn>;
    options: Record<string, unknown>;
  }>,
}));

vi.mock("sockjs-client", () => {
  function MockSockJS(url: string, _ignored?: unknown, options?: unknown) {
    mockState.sockJsCtor(url, options);
    const socket = { readyState: 0 };
    mockState.sockJsInstances.push(socket);
    return socket;
  }
  return { default: MockSockJS };
});

vi.mock("@stomp/stompjs", () => {
  class MockClient {
    connected = false;
    options: Record<string, unknown>;
    activate = vi.fn(() => {
      const factory = this.options.webSocketFactory;
      if (typeof factory === "function") factory();
    });
    deactivate = vi.fn();
    subscribe = vi.fn(() => ({ unsubscribe: vi.fn() }));
    watchForReceipt = vi.fn();
    publish = vi.fn();

    constructor(options: Record<string, unknown>) {
      this.options = options;
      mockState.clientInstances.push(this);
    }
  }

  return { Client: MockClient };
});

import { SOCKET_NOT_CONNECTED_REASON } from "./constants";
import { createStompSession } from "./create-stomp-session";

describe("create-stomp-session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.clientInstances.length = 0;
    mockState.sockJsInstances.length = 0;
  });

  it("should route CONNECT/SUBSCRIBE/DISCONNECT commands", () => {
    const emit = vi.fn();
    const session = createStompSession(emit);

    session.handleCommand({
      type: "CONNECT",
      commandId: "cmd-connect",
      data: {
        url: "https://socket.example/ws",
      },
    });

    expect(mockState.sockJsCtor).toHaveBeenCalledWith(
      "https://socket.example/ws",
      undefined
    );
    expect(mockState.clientInstances).toHaveLength(1);

    const client = mockState.clientInstances[0];
    expect(client.activate).toHaveBeenCalledTimes(1);

    client.connected = true;
    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-subscribe",
      data: { topic: "/topic/a" },
    });

    expect(client.subscribe).toHaveBeenCalledWith(
      "/topic/a",
      expect.any(Function),
      expect.objectContaining({ receipt: expect.any(String) })
    );
    expect(emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "SUBSCRIBED" })
    );

    session.handleCommand({ type: "DISCONNECT" });
    expect(client.deactivate).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({
      type: "CONNECTION_STATE",
      data: {
        phase: "disconnected",
        isConnected: false,
        transportGeneration: 1,
      },
    });
  });

  it("creates a fresh SockJS transport for each STOMP connection attempt", () => {
    const session = createStompSession(vi.fn());
    session.handleCommand({
      type: "CONNECT",
      data: { url: "https://socket.example/ws" },
    });

    const client = mockState.clientInstances[0];
    const factory = client.options.webSocketFactory;
    expect(factory).toBeTypeOf("function");
    if (typeof factory !== "function") throw new Error("Missing socket factory");
    const nextSocket = factory();

    expect(mockState.sockJsInstances).toHaveLength(2);
    expect(nextSocket).not.toBe(mockState.sockJsInstances[0]);
    expect(session.getConnectionProbe().webSocketReadyState).toBe(nextSocket.readyState);
  });

  it("should set failed phase when onWebSocketError fires", () => {
    const emit = vi.fn();
    const session = createStompSession(emit);

    session.handleCommand({
      type: "CONNECT",
      commandId: "cmd-connect",
      data: {
        url: "https://socket.example/ws",
      },
    });

    const client = mockState.clientInstances[0];
    const onWebSocketError = client.options.onWebSocketError as
      | ((error: unknown) => void)
      | undefined;

    expect(onWebSocketError).toBeTypeOf("function");
    onWebSocketError?.("ws-failed");

    expect(emit).toHaveBeenCalledWith({
      type: "CONNECTION_STATE",
      data: {
        phase: "failed",
        isConnected: false,
        error: "ws-failed",
        transportGeneration: 1,
      },
    });
  });

  it("should expose transport and stomp flags from getConnectionProbe", () => {
    const session = createStompSession(vi.fn());

    expect(session.getConnectionProbe()).toEqual({
      isStompConnected: false,
      phase: "idle",
      isWebSocketOpen: false,
      webSocketReadyState: null,
      lastServerActivityAt: null,
      serverActivityStaleThresholdMs: 20_000,
      isServerActivityStale: false,
    });

    session.handleCommand({
      type: "CONNECT",
      commandId: "cmd-connect",
      data: {
        url: "https://socket.example/ws",
      },
    });

    const transportSocket = mockState.sockJsInstances[0];
    transportSocket.readyState = 1;
    const client = mockState.clientInstances[0];
    client.connected = true;

    expect(session.getConnectionProbe()).toEqual({
      isStompConnected: true,
      phase: "connecting",
      isWebSocketOpen: true,
      webSocketReadyState: 1,
      lastServerActivityAt: null,
      serverActivityStaleThresholdMs: 20_000,
      isServerActivityStale: false,
    });
  });

  it("should emit failed connection state when heartbeat is lost", () => {
    const emit = vi.fn();
    const session = createStompSession(emit);

    session.handleCommand({
      type: "CONNECT",
      commandId: "cmd-connect",
      data: {
        url: "https://socket.example/ws",
      },
    });

    const client = mockState.clientInstances[0];
    const onHeartbeatLost = client.options.onHeartbeatLost as
      | (() => void)
      | undefined;

    expect(onHeartbeatLost).toBeTypeOf("function");
    onHeartbeatLost?.();

    expect(emit).toHaveBeenCalledWith({
      type: "CONNECTION_STATE",
      data: {
        phase: "failed",
        isConnected: false,
        error: "heartbeat-lost",
        transportGeneration: 1,
      },
    });
  });

  it("should emit RETRYING for pending subscribe when socket is not connected", () => {
    const emit = vi.fn();
    const session = createStompSession(emit);

    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-subscribe",
      data: { topic: "/topic/retry" },
    });

    expect(emit).toHaveBeenCalledWith({
      type: "SUBSCRIPTION_STATE",
      commandId: "cmd-subscribe",
      data: {
        topic: "/topic/retry",
        status: "pending",
        transportGeneration: 0,
      },
    });
    expect(emit).toHaveBeenCalledWith({
      type: "RETRYING",
      commandId: "cmd-subscribe",
      data: {
        commandType: "SUBSCRIBE",
        topic: "/topic/retry",
        reason: SOCKET_NOT_CONNECTED_REASON,
      },
    });
  });

  function connectAndCaptureReceipts() {
    const emit = vi.fn();
    const session = createStompSession(emit);
    session.handleCommand({
      type: "CONNECT",
      data: { url: "https://socket.example/ws" },
    });
    const client = mockState.clientInstances[0];
    client.connected = true;
    const receipts = new Map<string, () => void>();
    client.watchForReceipt.mockImplementation((receiptId: string, callback: () => void) => {
      receipts.set(receiptId, callback);
    });
    return { emit, session, client, receipts };
  }

  it("marks a topic subscribed only after the current connection receipt", () => {
    const { emit, session, client, receipts } = connectAndCaptureReceipts();

    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-a",
      data: { topic: "/topic/a" },
    });
    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-b",
      data: { topic: "/topic/a" },
    });

    expect(client.subscribe).toHaveBeenCalledOnce();
    expect(emit.mock.calls.some((call) => call[0]?.type === "SUBSCRIBED")).toBe(false);

    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt as string;
    receipts.get(receiptId)?.();

    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "cmd-a" })
    );
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "cmd-b" })
    );
  });

  it("ignores a receipt from a replaced subscription", () => {
    const { emit, session, client, receipts } = connectAndCaptureReceipts();
    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-a",
      data: { topic: "/topic/a" },
    });
    const firstReceipt = client.subscribe.mock.calls[0]?.[2].receipt as string;
    const onConnect = client.options.onConnect as () => void;
    onConnect();
    const secondReceipt = client.subscribe.mock.calls[1]?.[2].receipt as string;

    receipts.get(firstReceipt)?.();
    expect(emit.mock.calls.some((call) => call[0]?.type === "SUBSCRIBED")).toBe(false);

    receipts.get(secondReceipt)?.();
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "cmd-a" })
    );
  });

  it("does not confirm a topic after unsubscribe", () => {
    const { emit, session, client, receipts } = connectAndCaptureReceipts();
    session.handleCommand({
      type: "SUBSCRIBE",
      commandId: "cmd-a",
      data: { topic: "/topic/a" },
    });
    session.handleCommand({
      type: "UNSUBSCRIBE",
      data: { topic: "/topic/a" },
    });
    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt as string;
    receipts.get(receiptId)?.();

    expect(emit.mock.calls.some((call) => call[0]?.type === "SUBSCRIBED")).toBe(false);
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: "ERROR", commandId: "cmd-a" })
    );
  });
});
