import type { StompSubscription } from "@stomp/stompjs";
import { describe, expect, it, vi } from "vitest";

import { subscribeTopicWithReceipt } from "./subscribe-topic-with-receipt";

function createClient(options?: { receiptDuringSubscribe?: boolean }) {
  const receipts = new Map<string, () => void>();
  const subscription = { id: "sub", unsubscribe: vi.fn() } as StompSubscription;
  const client = {
    subscribe: vi.fn((_topic: string, _callback: unknown, headers: { receipt: string }) => {
      if (options?.receiptDuringSubscribe) {
        receipts.get(headers.receipt)?.();
      }
      return subscription;
    }),
  };
  return { client, receipts, subscription };
}

describe("subscribeTopicWithReceipt", () => {
  it("registers the receipt watch before SUBSCRIBE and confirms only the current subscription", () => {
    const { client, receipts, subscription } = createClient();
    const tracked: StompSubscription[] = [];
    const onConfirmed = vi.fn();
    const active = new Map<string, StompSubscription>();

    const created = subscribeTopicWithReceipt({
      client,
      receipts,
      topic: "/topic/a",
      onMessage: vi.fn(),
      track: (value) => {
        tracked.push(value);
        active.set("/topic/a", value);
      },
      isCurrent: (value) => active.get("/topic/a") === value,
      onConfirmed,
    });

    expect(created.id).toBe(subscription.id);
    expect(receipts.size).toBe(1);
    expect(onConfirmed).not.toHaveBeenCalled();

    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt;
    receipts.get(receiptId)?.();
    expect(receipts.size).toBe(0);
    expect(onConfirmed).toHaveBeenCalledOnce();

    active.delete("/topic/a");
    receipts.get(receiptId)?.();
    expect(receipts.size).toBe(0);
    expect(onConfirmed).toHaveBeenCalledOnce();
  });

  it("confirms a receipt that arrives before the subscription is tracked", () => {
    const { client, receipts } = createClient({ receiptDuringSubscribe: true });
    const active = new Map<string, StompSubscription>();
    const onConfirmed = vi.fn();

    subscribeTopicWithReceipt({
      client,
      receipts,
      topic: "/topic/a",
      onMessage: vi.fn(),
      track: (value) => {
        active.set("/topic/a", value);
      },
      isCurrent: (value) => active.get("/topic/a") === value,
      onConfirmed,
    });

    expect(receipts.size).toBe(0);
    expect(onConfirmed).toHaveBeenCalledOnce();
  });

  it("removes the pending receipt even when SUBSCRIBE throws", () => {
    const { client, receipts } = createClient();
    client.subscribe.mockImplementation(() => { throw new Error("offline"); });
    expect(() => subscribeTopicWithReceipt({
      client,
      receipts,
      topic: "/topic/a",
      onMessage: vi.fn(),
      track: vi.fn(),
      isCurrent: () => true,
      onConfirmed: vi.fn(),
    })).toThrow("offline");
    expect(receipts.size).toBe(0);
  });

  it("drops messages for a subscription that is no longer current", () => {
    const { client, receipts, subscription } = createClient();
    const onMessage = vi.fn();
    let current: StompSubscription | null = null;

    const created = subscribeTopicWithReceipt({
      client,
      receipts,
      topic: "/topic/a",
      onMessage,
      track: (value) => {
        current = value;
      },
      isCurrent: (value) => current === value,
      onConfirmed: vi.fn(),
    });

    const messageCallback = client.subscribe.mock.calls[0]?.[1];
    created.unsubscribe();
    expect(receipts.size).toBe(0);
    current = null;
    messageCallback?.({ body: "late" });
    expect(onMessage).not.toHaveBeenCalled();
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
  });
});
