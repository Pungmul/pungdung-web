import type { StompSubscription } from "@stomp/stompjs";
import { describe, expect, it, vi } from "vitest";

import { subscribeTopicWithReceipt } from "./subscribe-topic-with-receipt";

function createClient(options?: { receiptDuringSubscribe?: boolean }) {
  const receipts = new Map<string, () => void>();
  const subscription = { id: "sub", unsubscribe: vi.fn() } as StompSubscription;
  const client = {
    watchForReceipt: vi.fn((receiptId: string, callback: () => void) => {
      receipts.set(receiptId, callback);
    }),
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
      topic: "/topic/a",
      onMessage: vi.fn(),
      track: (value) => {
        tracked.push(value);
        active.set("/topic/a", value);
      },
      isCurrent: (value) => active.get("/topic/a") === value,
      onConfirmed,
    });

    expect(created).toBe(subscription);
    expect(client.watchForReceipt).toHaveBeenCalledOnce();
    const watchOrder = client.watchForReceipt.mock.invocationCallOrder[0];
    const subscribeOrder = client.subscribe.mock.invocationCallOrder[0];
    expect(watchOrder).toBeLessThan(subscribeOrder);
    expect(onConfirmed).not.toHaveBeenCalled();

    const receiptId = client.subscribe.mock.calls[0]?.[2].receipt;
    receipts.get(receiptId)?.();
    expect(onConfirmed).toHaveBeenCalledOnce();

    active.delete("/topic/a");
    receipts.get(receiptId)?.();
    expect(onConfirmed).toHaveBeenCalledOnce();
  });

  it("confirms a receipt that arrives before the subscription is tracked", () => {
    const { client } = createClient({ receiptDuringSubscribe: true });
    const active = new Map<string, StompSubscription>();
    const onConfirmed = vi.fn();

    subscribeTopicWithReceipt({
      client,
      topic: "/topic/a",
      onMessage: vi.fn(),
      track: (value) => {
        active.set("/topic/a", value);
      },
      isCurrent: (value) => active.get("/topic/a") === value,
      onConfirmed,
    });

    expect(onConfirmed).toHaveBeenCalledOnce();
  });

  it("drops messages for a subscription that is no longer current", () => {
    const { client, subscription } = createClient();
    const onMessage = vi.fn();
    let current: StompSubscription | null = null;

    subscribeTopicWithReceipt({
      client,
      topic: "/topic/a",
      onMessage,
      track: (value) => {
        current = value;
      },
      isCurrent: (value) => current === value,
      onConfirmed: vi.fn(),
    });

    const messageCallback = client.subscribe.mock.calls[0]?.[1];
    current = null;
    messageCallback?.({ body: "late" });
    expect(onMessage).not.toHaveBeenCalled();
    expect(subscription.unsubscribe).not.toHaveBeenCalled();
  });
});
