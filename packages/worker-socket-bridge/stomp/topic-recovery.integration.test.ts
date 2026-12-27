import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SocketManager } from "../src/client/socket-manager";

const chat = "/sub/chat/message/1";
const lightning = "/sub/lightning-meeting/search";
const broker = vi.hoisted(() => ({
  active: new Map<string, string>(),
  commands: [] as string[],
  receipts: [] as Array<() => void>,
  send: (_topic: string) => {},
  dropReceipt: "",
  reject: "",
  rejectUnsubscribe: false,
}));

// 실제 STOMP 클라이언트가 전송한 프레임으로 활성 구독 ID를 추적한다.
vi.mock("sockjs-client", () => ({
  default: class {
    readyState = 0;
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: string }) => void;

    constructor() {
      queueMicrotask(() => {
        this.readyState = 1;
        this.onopen?.();
      });
      broker.send = (topic) => {
        for (const [id, destination] of broker.active) {
          if (destination === topic) this.emit(`MESSAGE\nsubscription:${id}\ndestination:${topic}\nmessage-id:m\n\n{}`);
        }
      };
    }

    emit(frame: string) {
      this.onmessage?.({ data: frame + "\n\n\0" });
    }

    send(frame: string) {
      const [command] = frame.split("\n");
      const headers = Object.fromEntries(frame.split("\n").slice(1).map(line => line.split(":")));
      if (command === "CONNECT") {
        broker.commands.push(command);
        queueMicrotask(() => this.emit("CONNECTED\nversion:1.2\nheart-beat:0,0"));
      } else if (command === "SUBSCRIBE") {
        broker.commands.push("subscribe " + headers.destination);
        if (broker.reject === headers.destination) throw new Error("Subscription rejected");
        broker.active.set(headers.id, headers.destination);
        const confirm = () => this.emit("RECEIPT\nreceipt-id:" + headers.receipt);
        if (broker.dropReceipt === headers.destination) broker.receipts.push(confirm);
        else queueMicrotask(confirm);
      } else if (command === "UNSUBSCRIBE") {
        broker.commands.push("unsubscribe " + broker.active.get(headers.id));
        if (broker.rejectUnsubscribe) throw new Error("Unsubscribe failed");
        broker.active.delete(headers.id);
      } else if (command === "DISCONNECT") {
        queueMicrotask(() => this.emit("RECEIPT\nreceipt-id:" + headers.receipt));
      }
    }

    close() {
      this.readyState = 3;
      broker.active.clear();
      this.onclose?.();
    }
  },
}));

describe("토픽 단위 자동 복구", () => {
  let socket: SocketManager;
  beforeEach(async () => {
    vi.useFakeTimers();
    broker.commands.length = 0;
    broker.receipts.length = 0;
    broker.reject = broker.dropReceipt = "";
    broker.rejectUnsubscribe = false;
    socket = new SocketManager({ fallbackChain: ["main-thread"], idleDisconnectMs: 0 });
    await socket.connect({ url: "https://example.test/ws" });
  });
  afterEach(async () => {
    await socket.disconnect();
    vi.useRealTimers();
  });

  it("RECEIPT만 누락되면 이전 ID를 먼저 해제하고 정상 토픽과 연결을 유지한다", async () => {
    const onChat = vi.fn();
    const onLightning = vi.fn();
    await socket.subscribe(lightning, onLightning);
    broker.dropReceipt = chat;
    const first = socket.subscribe(chat, onChat);
    await vi.advanceTimersByTimeAsync(3_001);
    await first;
    expect(socket.getTopicStatus(chat)).toBe("error");
    broker.send(lightning);
    expect(onLightning).toHaveBeenCalledOnce();
    broker.dropReceipt = "";
    await vi.advanceTimersByTimeAsync(3_000);
    expect(broker.commands).toEqual(["CONNECT", "subscribe " + lightning, "subscribe " + chat,
      "unsubscribe " + chat, "subscribe " + chat]);
    expect(Array.from(broker.active.values())).toEqual([lightning, chat]);
    expect(socket.getTopicStatus(chat)).toBe("subscribed");
    broker.send(chat);
    expect(onChat).toHaveBeenCalledOnce();
  });

  it("해제 전송 실패 후 늦은 확인을 무시하고 다음 재시도에서 한 번만 수신한다", async () => {
    const receive = vi.fn();
    broker.dropReceipt = chat;
    broker.rejectUnsubscribe = true;
    const first = socket.subscribe(chat, receive);
    await vi.advanceTimersByTimeAsync(6_001);
    await first;

    expect(broker.commands).toEqual(["CONNECT", "subscribe " + chat, "unsubscribe " + chat]);
    broker.receipts[0]!();
    broker.send(chat);
    expect(receive).not.toHaveBeenCalled();
    expect(socket.getTopicStatus(chat)).toBe("error");

    broker.rejectUnsubscribe = false;
    broker.dropReceipt = "";
    await vi.advanceTimersByTimeAsync(6_000);
    expect(socket.getTopicStatus(chat)).toBe("subscribed");
    expect(Array.from(broker.active.values())).toEqual([chat]);
    broker.send(chat);
    expect(receive).toHaveBeenCalledOnce();
  });

  it("수동 재시도가 겹쳐도 하나만 만들고 이전 RECEIPT로 준비 완료 처리하지 않는다", async () => {
    broker.dropReceipt = chat;
    const first = socket.subscribe(chat, vi.fn());
    await vi.advanceTimersByTimeAsync(3_001);
    await first;
    const retry = Promise.all([socket.resyncTopics([chat, chat]), socket.resyncTopics([chat])]);
    await vi.advanceTimersByTimeAsync(1);
    broker.receipts[0]!();
    expect(socket.getTopicStatus(chat)).toBe("pending");
    broker.receipts[1]!();
    await retry;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(socket.getTopicStatus(chat)).toBe("subscribed");
    expect(broker.receipts).toHaveLength(2);
    expect(broker.active.size).toBe(1);
  });

  it("첫 구독 예외가 반복돼도 기존 리스너를 보존하고 간격을 늘려 복구한다", async () => {
    const receive = vi.fn();
    broker.reject = chat;
    await socket.subscribe(chat, receive);
    await vi.advanceTimersByTimeAsync(8_999);
    expect(broker.commands).toEqual(["CONNECT", "subscribe " + chat, "subscribe " + chat]);
    broker.reject = "";
    await vi.advanceTimersByTimeAsync(1);
    expect(socket.getTopicStatus(chat)).toBe("subscribed");
    broker.send(chat);
    expect(receive).toHaveBeenCalledOnce();
  });

  it("장기 장애에서 재시도 간격을 30초로 제한하고 정상 구독은 건드리지 않는다", async () => {
    await socket.subscribe(lightning, vi.fn());
    broker.reject = chat;
    await socket.subscribe(chat, vi.fn());
    for (const delay of [3, 6, 12, 24, 30, 30]) {
      const count = broker.commands.length;
      await vi.advanceTimersByTimeAsync(delay * 1_000 - 1);
      expect(broker.commands).toHaveLength(count);
      await vi.advanceTimersByTimeAsync(1);
      expect(broker.commands).toHaveLength(count + 1);
    }
    broker.reject = "";
    await socket.resyncTopics([chat, lightning]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.getTopicStatus(chat)).toBe("subscribed");
    expect(broker.commands.filter(command => command === "subscribe " + lightning)).toHaveLength(1);
    expect(broker.commands.filter(command => command === "subscribe " + chat)).toHaveLength(8);
    expect(broker.commands.filter(command => command === "CONNECT")).toHaveLength(1);
  });

  it("마지막 리스너가 사라지면 오류 재시도를 중단한다", async () => {
    broker.reject = chat;
    const listener = await socket.subscribe(chat, vi.fn());
    await listener.unsubscribe();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(broker.commands).toEqual(["CONNECT", "subscribe " + chat]);
  });
});
