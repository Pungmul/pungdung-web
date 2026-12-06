import type { MessagePort } from "node:worker_threads";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  clientInstances: [] as Array<{
    connected: boolean;
    options: Record<string, unknown>;
    subscribe: ReturnType<typeof vi.fn>;
    watchForReceipt: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("sockjs-client", () => ({
  default: function MockSockJS() {
    return { readyState: 0 };
  },
}));

vi.mock("@stomp/stompjs", () => {
  class MockClient {
    connected = false;
    options: Record<string, unknown>;
    activate = vi.fn();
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

import { createSharedStompHub } from "./shared-stomp-hub";

function createPort() {
  const messages: Array<{ type?: string; commandId?: string | null; data?: { topic?: string; phase?: string } }> = [];
  const port = {
    postMessage(message: (typeof messages)[number]) {
      messages.push(message);
    },
    addEventListener: vi.fn(),
    start: vi.fn(),
    close: vi.fn(),
  };
  return { port: port as unknown as MessagePort, messages };
}

describe("shared stomp hub receipts", () => {
  beforeEach(() => {
    mockState.clientInstances.length = 0;
  });

  it("keeps one broker subscription and confirms every listener after the current receipt", () => {
    const hub = createSharedStompHub();
    const first = createPort();
    const second = createPort();
    const firstId = hub.connectClient(first.port);
    const secondId = hub.connectClient(second.port);
    const receipts = new Map<string, () => void>();

    hub.handleMessage(
      { type: "CONNECT", commandId: "connect", data: { url: "https://socket.example/ws" } },
      firstId
    );
    const client = mockState.clientInstances[0];
    client.connected = true;
    client.watchForReceipt.mockImplementation((receiptId: string, callback: () => void) => {
      receipts.set(receiptId, callback);
    });
    (client.options.onConnect as () => void)();

    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "sub-1", data: { topic: "/topic/a" } },
      firstId
    );
    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "sub-2", data: { topic: "/topic/a" } },
      secondId
    );

    expect(client.subscribe).toHaveBeenCalledOnce();
    expect(first.messages.some((message) => message.type === "SUBSCRIBED")).toBe(false);
    expect(second.messages.some((message) => message.type === "SUBSCRIBED")).toBe(false);

    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt as string;
    receipts.get(receiptId)?.();

    expect(first.messages).toContainEqual(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "sub-1" })
    );
    expect(second.messages).toContainEqual(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "sub-2" })
    );
  });

  it("로그아웃은 다른 탭이 연결되어 있어도 공유 소켓을 종료한다", async () => {
    const hub = createSharedStompHub();
    const first = createPort();
    const second = createPort();
    const firstId = hub.connectClient(first.port);
    hub.connectClient(second.port);
    hub.handleMessage({ type: "CONNECT", data: { url: "https://socket.example/ws" } }, firstId);
    const client = mockState.clientInstances[0];
    client.connected = true;
    (client.options.onConnect as () => void)();
    hub.handleMessage({ type: "DISCONNECT", data: { forceLogout: true }, commandId: "logout" }, firstId);
    await vi.waitFor(() => expect(client.deactivate).toHaveBeenCalledOnce());
    expect(first.messages).toContainEqual(expect.objectContaining({ type: "DISCONNECTED", commandId: "logout" }));
    expect(second.messages.some((message) => message.type === "DISCONNECTED")).toBe(true);
    const count = first.messages.length;
    (client.options.onConnect as () => void)();
    expect(first.messages.slice(count).some((message) => message.type === "CONNECTED")).toBe(false);
  });

  it("로그아웃 종료 후 새 로그인은 공유 워커를 다시 사용할 수 있다", async () => {
    const hub = createSharedStompHub();
    const first = createPort();
    const firstId = hub.connectClient(first.port);
    hub.handleMessage({ type: "CONNECT", data: { url: "https://socket.example/ws" } }, firstId);
    const oldClient = mockState.clientInstances[0];
    hub.handleMessage({ type: "DISCONNECT", data: { forceLogout: true } }, firstId);
    await vi.waitFor(() => expect(first.port.close).toHaveBeenCalledOnce());
    const next = createPort();
    const nextId = hub.connectClient(next.port);
    hub.handleMessage({ type: "CONNECT", data: { url: "https://socket.example/ws" } }, nextId);
    expect(mockState.clientInstances).toHaveLength(2);
    (oldClient.options.onConnect as () => void)();
    expect(next.messages.some((message) => message.type === "CONNECTED" || (message.type === "CONNECTION_STATE" && message.data?.phase === "connected"))).toBe(false);
  });

  it("does not confirm a listener that left before the receipt", () => {
    const hub = createSharedStompHub();
    const staying = createPort();
    const leaving = createPort();
    const stayingId = hub.connectClient(staying.port);
    const leavingId = hub.connectClient(leaving.port);
    const receipts = new Map<string, () => void>();

    hub.handleMessage(
      { type: "CONNECT", data: { url: "https://socket.example/ws" } },
      stayingId
    );
    const client = mockState.clientInstances[0];
    client.connected = true;
    client.watchForReceipt.mockImplementation((receiptId: string, callback: () => void) => {
      receipts.set(receiptId, callback);
    });
    (client.options.onConnect as () => void)();

    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "stay", data: { topic: "/topic/a" } },
      stayingId
    );
    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "leave", data: { topic: "/topic/a" } },
      leavingId
    );
    hub.handleMessage({ type: "UNSUBSCRIBE", data: { topic: "/topic/a" } }, leavingId);

    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt as string;
    receipts.get(receiptId)?.();

    expect(leaving.messages.some((message) => message.type === "SUBSCRIBED")).toBe(false);
    expect(staying.messages).toContainEqual(
      expect.objectContaining({ type: "SUBSCRIBED", commandId: "stay" })
    );
    expect(client.subscribe).toHaveBeenCalledOnce();
  });

  it("replaces the shared connection without dropping another tab", async () => {
    const hub = createSharedStompHub();
    const first = createPort();
    const second = createPort();
    const firstId = hub.connectClient(first.port);
    const secondId = hub.connectClient(second.port);

    hub.handleMessage(
      { type: "CONNECT", data: { url: "https://socket.example/ws" } },
      firstId
    );
    const client = mockState.clientInstances[0];
    client.connected = true;
    const receipts = new Map<string, () => void>();
    client.watchForReceipt.mockImplementation((receiptId: string, callback: () => void) => {
      receipts.set(receiptId, callback);
    });
    (client.options.onConnect as () => void)();
    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "stay", data: { topic: "/topic/a" } },
      firstId
    );
    hub.handleMessage(
      { type: "SUBSCRIBE", commandId: "other", data: { topic: "/topic/a" } },
      secondId
    );
    receipts.get(client.subscribe.mock.calls[0]?.[2].receipt as string)?.();

    hub.handleMessage(
      { type: "RECONNECT", commandId: "reconnect", data: { url: "https://socket.example/ws" } },
      firstId
    );
    await Promise.resolve();
    const replacement = mockState.clientInstances[1];
    expect(replacement).toBeDefined();
    replacement.connected = true;
    const nextReceipts = new Map<string, () => void>();
    replacement.watchForReceipt.mockImplementation((receiptId: string, callback: () => void) => {
      nextReceipts.set(receiptId, callback);
    });
    (replacement.options.onConnect as () => void)();
    nextReceipts.get(replacement.subscribe.mock.calls.at(-1)?.[2].receipt as string)?.();

    expect(second.messages.filter((message) => message.type === "SUBSCRIBED").length).toBeGreaterThan(0);
    expect(client.deactivate).toHaveBeenCalled();
  });
});
