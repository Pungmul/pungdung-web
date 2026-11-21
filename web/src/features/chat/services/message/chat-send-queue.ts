import { recordChatRecoveryEvent } from "@/core/dev/chat-recovery-test/chat-recovery-trace";

import { Toast } from "@/shared/store";

import { createPendingImageMessage } from "./create-pending-image-message.service";
import { createPendingTextMessage } from "./create-pending-text-message.service";
import { removePendingMatchedBySocketTextEcho } from "./remove-pending-matched-by-socket-text-echo.service";
import { sendImageMessage, sendTextMessage } from "../../api";
import { withChatCacheStore } from "../../lib/indexed-db/open-chat-cache-db";
import type { PendingMessage } from "../../types";
import type { Message } from "../../types";

type SendStatus = "waiting" | "sending" | "sent" | "failed";
type Item = { message: PendingMessage; status: SendStatus; files: File[] };
type SavedItem = { message: PendingMessage; status: SendStatus; files: { blob: Blob; name: string; lastModified: number }[] };
type SavedQueue = { key: string; items: SavedItem[] };
type RoomQueue = {
  items: Item[];
  snapshot: PendingMessage[];
  listeners: Set<() => void>;
  timers: Map<string, ReturnType<typeof setTimeout>>;
  ready: boolean;
  failed: boolean;
  sending: boolean;
  active: number;
  writes: Promise<void>;
};

const queues = new Map<string, RoomQueue>();
const empty: PendingMessage[] = [];
const keyFor = (username: string, roomId: string) => `pending:${encodeURIComponent(username)}:${roomId}`;

function roomQueue(key: string): RoomQueue {
  let queue = queues.get(key);
  if (!queue) {
    queue = { items: [], snapshot: empty, listeners: new Set(), timers: new Map(), ready: false, failed: false, sending: false, active: 0, writes: Promise.resolve() };
    queues.set(key, queue);
  }
  return queue;
}

function persist(key: string, queue: RoomQueue) {
  if (queue.active > 0) return;
  queue.writes = queue.writes.catch(() => {}).then(async () => {
    if (queue.active > 0) return;
    const items = queue.items.map(({ message, status, files }) => ({
      message: { ...message, imageUrlList: message.chatType === "IMAGE" ? [] : message.imageUrlList }, status,
      files: files.map((file) => ({ blob: file, name: file.name, lastModified: file.lastModified })),
    }));
    const result = await withChatCacheStore<IDBValidKey>("readwrite", (store) => store.put({ key, items }));
    if (result === undefined) throw new Error("IndexedDB unavailable");
  }).catch((error: unknown) => {
    console.error("Failed to save pending chat messages", error);
    Toast.show({ type: "error", message: "전송하지 못한 메시지를 저장하지 못했습니다." });
  });
}

function update(key: string, queue: RoomQueue) {
  queue.snapshot = queue.items.map((item) => item.message);
  queue.listeners.forEach((listener) => listener());
  persist(key, queue);
}

function setFailed(key: string, queue: RoomQueue, id: string, toast: boolean) {
  const item = queue.items.find((entry) => String(entry.message.id) === id);
  if (!item || item.status !== "waiting") return;
  item.status = "failed";
  item.message = { ...item.message, state: "failed" };
  queue.timers.delete(id);
  update(key, queue);
  if (toast) Toast.show({ type: "error", message: "인터넷 연결을 확인한 후 다시 시도해 주세요." });
}

function queueTimeout(key: string, queue: RoomQueue, id: string) {
  if (queue.ready) return;
  if (queue.failed) {
    setFailed(key, queue, id, true);
  } else {
    queue.timers.set(id, setTimeout(() => setFailed(key, queue, id, true), 5_000));
  }
}

async function flush(key: string, queue: RoomQueue) {
  if (!queue.ready || queue.sending) return;
  const item = queue.items.find((entry) => entry.status === "waiting");
  if (!item) return;
  const id = String(item.message.id);
  clearTimeout(queue.timers.get(id));
  queue.timers.delete(id);
  item.status = "sending";
  queue.sending = true;
  update(key, queue);
  recordChatRecoveryEvent({
    kind: "send.request",
    detail: { roomId: item.message.chatRoomUUID, chatType: item.message.chatType },
  });
  try {
    if (item.message.chatType === "TEXT") {
      await sendTextMessage(item.message.chatRoomUUID, { content: item.message.content ?? "", clientId: id });
    } else if (item.message.chatType === "IMAGE") {
      const data = new FormData();
      item.files.forEach((file) => data.append("files", file));
      data.append("clientId", id);
      await sendImageMessage(item.message.chatRoomUUID, data);
    }
    if (queue.items.includes(item)) item.status = "sent";
  } catch {
    if (queue.items.includes(item)) {
      item.status = "failed";
      item.message = { ...item.message, state: "failed" };
      Toast.show({ type: "error", message: "채팅 전송에 실패했습니다." });
    }
  } finally {
    queue.sending = false;
    update(key, queue);
    void flush(key, queue);
  }
}

export const chatSendQueue = {
  subscribe(username: string, roomId: string, listener: () => void) {
    const queue = roomQueue(keyFor(username, roomId));
    queue.listeners.add(listener);
    return () => queue.listeners.delete(listener);
  },
  snapshot(username: string, roomId: string) { return roomQueue(keyFor(username, roomId)).snapshot; },
  async enter(username: string, roomId: string) {
    if (!username || !roomId) return;
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    queue.active += 1;
    queue.writes = queue.writes.catch(() => {}).then(async () => {
      if (queue.active === 0) return;
      const saved = await withChatCacheStore<SavedQueue | undefined>("readonly", (store) => store.get(key));
      if (queue.active === 0 || !saved?.items?.length) return;
      const existing = new Set(queue.items.map((item) => String(item.message.id)));
      const restored = saved.items.filter((item) => !existing.has(String(item.message.id))).map((item): Item => {
        const failed = item.status !== "sent";
        const state = failed ? "failed" : "pending";
        const files = item.files.map(({ blob, name, lastModified }) => new File([blob], name, { type: blob.type, lastModified }));
        const message: PendingMessage = item.message.chatType === "IMAGE"
          ? { ...item.message, imageUrlList: files.map((file) => URL.createObjectURL(file)), state }
          : { ...item.message, state };
        return { status: failed ? "failed" : "sent", message, files };
      });
      queue.items = [...restored, ...queue.items];
      update(key, queue);
      await withChatCacheStore<undefined>("readwrite", (store) => store.delete(key));
    }).catch((error: unknown) => {
      console.error("Failed to restore pending chat messages", error);
    });
    await queue.writes;
  },
  leave(username: string, roomId: string) {
    if (!username || !roomId) return;
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    queue.active = Math.max(0, queue.active - 1);
    persist(key, queue);
  },
  setReady(username: string, roomId: string, ready: boolean, failed: boolean) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    queue.ready = ready;
    queue.failed = failed;
    if (ready) {
      queue.timers.forEach((timer) => clearTimeout(timer));
      queue.timers.clear();
      void flush(key, queue);
    }
  },
  text(username: string, roomId: string, content: string) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const message = createPendingTextMessage({ senderUsername: username, chatRoomUUID: roomId, content });
    queue.items.push({ message, status: "waiting", files: [] });
    update(key, queue);
    queueTimeout(key, queue, String(message.id));
    void flush(key, queue);
  },
  image(username: string, roomId: string, files: FileList) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const message = createPendingImageMessage({ senderUsername: username, chatRoomUUID: roomId, files });
    queue.items.push({ message, status: "waiting", files: Array.from(files) });
    update(key, queue);
    queueTimeout(key, queue, String(message.id));
    void flush(key, queue);
  },
  remove(username: string, roomId: string, id: string | number) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const item = queue.items.find((entry) => entry.message.id === id);
    if (!item) return;
    item.message.imageUrlList?.forEach((url) => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); });
    clearTimeout(queue.timers.get(String(id)));
    queue.timers.delete(String(id));
    queue.items = queue.items.filter((entry) => entry !== item);
    update(key, queue);
  },
  echo(username: string, roomId: string, message: Message) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const eligible = queue.items.filter((item) => item.status === "sending" || item.status === "sent").map((item) => item.message);
    const remaining = removePendingMatchedBySocketTextEcho(eligible, message, username);
    if (remaining === eligible) return;
    const ids = new Set(remaining.map((item) => String(item.id)));
    for (const item of [...queue.items]) {
      if ((item.status === "sending" || item.status === "sent") && !ids.has(String(item.message.id))) this.remove(username, roomId, item.message.id);
    }
  },
  retry(username: string, roomId: string, failed: PendingMessage) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const item = queue.items.find((entry) => entry.message.id === failed.id && entry.status === "failed");
    if (!item) return;
    queue.items = queue.items.filter((entry) => entry !== item);
    item.status = "waiting";
    item.message = { ...item.message, state: "pending" };
    queue.items.push(item);
    update(key, queue);
    queueTimeout(key, queue, String(item.message.id));
    void flush(key, queue);
  },
};
