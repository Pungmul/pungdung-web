import { reportChatMessageMatchDelay } from "@/core/config/report-app-error/report-chat-message-match-delay";
import { recordChatRecoveryEvent } from "@/core/dev/chat-recovery-test/chat-recovery-trace";

import { Toast } from "@/shared/store";

import { createPendingImageMessage } from "./create-pending-image-message.service";
import { createPendingTextMessage } from "./create-pending-text-message.service";
import { loadPendingQueue, savePendingQueue, type SendStatus } from "./pending-image-storage";
import { removePendingMatchedBySocketTextEcho } from "./remove-pending-matched-by-socket-text-echo.service";
import { sendImageMessage, sendTextMessage } from "../../api";
import { flushChatCacheWrites } from "../../lib/indexed-db/open-chat-cache-db";
import type { PendingMessage } from "../../types";
import type { Message } from "../../types";

const SEND_WAIT_MS = 5_000;
const MATCH_WAIT_MS = 10_000;

type Item = { message: PendingMessage; status: SendStatus; files: File[]; queuedAt: number; failedAt?: number; matchTimer?: ReturnType<typeof setTimeout>; matchReported?: boolean; monitorEligible?: boolean };
type RoomQueue = {
  items: Item[];
  disposed: boolean;
  snapshot: PendingMessage[];
  listeners: Set<() => void>;
  waitTimer: ReturnType<typeof setTimeout> | null;
  waitGeneration: number;
  ready: boolean;
  /** 대기 만료 또는 복구 최종 실패. 복구 성공 전에는 새 전송도 요청하지 않는다. */
  sendBlocked: boolean;
  sending: boolean;
  activeRequest: { item: Item; controller: AbortController } | null;
  active: number;
  writes: Promise<void>;
  writeGeneration: number;
  savedIds: Set<string>;
  savedValues: Map<string, string>;
};

const queues = new Map<string, RoomQueue>();
let socketConnected = true;
const empty: PendingMessage[] = [];
const keyFor = (username: string, roomId: string) => `pending:${encodeURIComponent(username)}:${roomId}`;

function roomQueue(key: string): RoomQueue {
  let queue = queues.get(key);
  if (!queue) {
    queue = {
      items: [],
      disposed: false,
      snapshot: empty,
      listeners: new Set(),
      waitTimer: null,
      waitGeneration: 0,
      ready: false,
      sendBlocked: false,
      sending: false,
      activeRequest: null,
      active: 0,
      writes: Promise.resolve(),
      writeGeneration: 0,
      savedIds: new Set(),
      savedValues: new Map(),
    };
    queues.set(key, queue);
  }
  return queue;
}

function persist(key: string, queue: RoomQueue, immediate = false) {
  if (queue.disposed) return;
  const generation = ++queue.writeGeneration;
  queue.writes = queue.writes.catch(() => {}).then(async () => {
    if (queue.disposed) return;
    const items = queue.items.map(({ message, status, files, queuedAt, failedAt }) => ({
      message: message.chatType === "IMAGE" ? { ...message, imageUrlList: [] } : message, status,
      files: files.map((file) => ({ blob: file, name: file.name, lastModified: file.lastModified })),
      queuedAt, ...(failedAt === undefined ? {} : { failedAt }),
    }));
    const ids = new Set(items.map((item) => String(item.message.id)));
    const removed = [...queue.savedIds].filter((id) => !ids.has(id));
    const changed = items.filter((item) => queue.savedValues.get(String(item.message.id)) !== JSON.stringify(item));
    const saving = savePendingQueue({ key, items: changed }, removed, queue.savedIds);
    if (immediate) void flushChatCacheWrites().catch(() => {});
    await saving;
    queue.savedIds = ids;
    queue.savedValues = new Map(items.map((item) => [String(item.message.id), JSON.stringify(item)]));
    if (generation === queue.writeGeneration && queue.active === 0 && !queue.sending && !queue.items.some((item) => item.status === "waiting") && queues.get(key) === queue) {
      for (const item of queue.items) item.message.imageUrlList?.forEach((url) => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); });
      queues.delete(key);
    }
  }).catch((error: unknown) => {
    if (queue.disposed) return;
    console.error("Failed to save pending chat messages", error);
    Toast.show({ type: "error", message: "전송하지 못한 메시지를 저장하지 못했습니다." });
  });
}

function isMonitorVisible() {
  return typeof document !== "undefined" && document.visibilityState === "visible";
}

function syncMatchMonitoring(queue: RoomQueue) {
  for (const item of queue.items) {
    const shouldMonitor = !queue.disposed && queue.active > 0 && socketConnected && isMonitorVisible() &&
      item.status === "sent" && item.monitorEligible && !item.matchReported;
    if (!shouldMonitor && item.matchTimer) {
      clearTimeout(item.matchTimer);
      delete item.matchTimer;
    }
    if (!shouldMonitor || item.matchTimer) continue;
    item.matchTimer = setTimeout(() => {
      delete item.matchTimer;
      if (queue.disposed || queue.active === 0 || !socketConnected || !isMonitorVisible() || item.status !== "sent" || !queue.items.includes(item)) return;
      item.matchReported = true;
      if (item.message.chatType === "TEXT" || item.message.chatType === "IMAGE") {
        reportChatMessageMatchDelay({ chatType: item.message.chatType, recoveryReady: queue.ready });
      }
    }, MATCH_WAIT_MS);
  }
}

function update(key: string, queue: RoomQueue) {
  if (queue.disposed) return;
  syncMatchMonitoring(queue);
  queue.snapshot = queue.items.map((item) => item.message);
  queue.listeners.forEach((listener) => listener());
  persist(key, queue);
}

function clearWait(queue: RoomQueue) {
  if (queue.waitTimer) clearTimeout(queue.waitTimer);
  queue.waitTimer = null;
  queue.waitGeneration += 1;
}

function failWaitingBundle(key: string, queue: RoomQueue) {
  clearWait(queue);
  const waiting = queue.items.filter((item) => item.status === "waiting");
  const alreadyBlocked = queue.sendBlocked;
  queue.sendBlocked = true;
  if (waiting.length === 0) return;
  for (const item of waiting) {
    item.status = "failed";
    item.failedAt = Date.now();
    item.message = { ...item.message, state: "failed" };
  }
  update(key, queue);
  if (!alreadyBlocked) {
    Toast.show({ type: "error", message: "인터넷 연결을 확인한 후 다시 시도해 주세요." });
  }
}

function armWait(key: string, queue: RoomQueue) {
  if (queue.ready || queue.sendBlocked || queue.waitTimer) return;
  if (!queue.items.some((item) => item.status === "waiting")) return;
  const generation = queue.waitGeneration;
  queue.waitTimer = setTimeout(() => {
    if (queue.waitGeneration !== generation) return;
    queue.waitTimer = null;
    failWaitingBundle(key, queue);
  }, SEND_WAIT_MS);
}

function enqueue(key: string, queue: RoomQueue, message: PendingMessage, files: File[]) {
  if (queue.sendBlocked) {
    queue.items.push({ message: { ...message, state: "failed" }, status: "failed", files, queuedAt: Date.now(), failedAt: Date.now() });
    update(key, queue);
    return;
  }
  queue.items.push({ message, status: "waiting", files, queuedAt: Date.now() });
  update(key, queue);
  if (queue.ready) void flush(key, queue);
  else armWait(key, queue);
}

async function flush(key: string, queue: RoomQueue) {
  if (queue.disposed || !queue.ready || queue.sending) return;
  const item = queue.items.find((entry) => entry.status === "waiting");
  if (!item) return;
  const id = String(item.message.id);
  item.status = "sending";
  queue.sending = true;
  const controller = new AbortController();
  queue.activeRequest = { item, controller };
  update(key, queue);
  recordChatRecoveryEvent({
    kind: "send.request",
    detail: { roomId: item.message.chatRoomUUID, chatType: item.message.chatType },
  });
  try {
    if (item.message.chatType === "TEXT") {
      await sendTextMessage(item.message.chatRoomUUID, { content: item.message.content ?? "", clientId: id }, controller.signal);
    } else if (item.message.chatType === "IMAGE") {
      const data = new FormData();
      item.files.forEach((file) => data.append("files", file));
      data.append("clientId", id);
      await sendImageMessage(item.message.chatRoomUUID, data, controller.signal);
    }
    if (!controller.signal.aborted && queue.items.includes(item)) {
      item.status = "sent";
      item.monitorEligible = queue.active > 0 && socketConnected;
    }
  } catch {
    if (!controller.signal.aborted && queue.items.includes(item)) {
      item.status = "unknown";
      item.failedAt = Date.now();
      item.message = { ...item.message, state: "failed" };
      Toast.show({ type: "error", message: "채팅 전송에 실패했습니다." });
    }
  } finally {
    queue.sending = false;
    queue.activeRequest = null;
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
    syncMatchMonitoring(queue);
    queue.writes = queue.writes.catch(() => {}).then(async () => {
      if (queue.active === 0) return;
      const saved = await loadPendingQueue(key);
      if (queue.disposed || queue.active === 0 || !saved?.items?.length) return;
      queue.savedIds = new Set(saved.items.map((item) => String(item.message.id)));
      queue.savedValues = new Map(saved.items.map((item) => [String(item.message.id), JSON.stringify(item)]));
      const existing = new Set(queue.items.map((item) => String(item.message.id)));
      const restored = saved.items.filter((item) => !existing.has(String(item.message.id))).map((item): Item => {
        const status = item.status === "sending" ? "unknown" : item.status === "waiting" ? "failed" : item.status;
        const state = status === "sent" ? "pending" : "failed";
        const files = item.files.map(({ blob, name, lastModified }) => new File([blob], name, { type: blob.type, lastModified }));
        const message: PendingMessage = item.message.chatType === "IMAGE"
          ? { ...item.message, imageUrlList: files.map((file) => URL.createObjectURL(file)), state }
          : { ...item.message, state };
        return { status, message, files, queuedAt: item.queuedAt ?? (Date.parse(item.message.createdAt) || 0), ...(item.failedAt === undefined ? {} : { failedAt: item.failedAt }) };
      });
      queue.items = [...restored, ...queue.items];
      update(key, queue);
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
    if (queue.active === 0) for (const item of queue.items) item.monitorEligible = false;
    syncMatchMonitoring(queue);
    void flushChatCacheWrites().catch(() => {});
    persist(key, queue, true);
  },
  setReady(username: string, roomId: string, ready: boolean, failed: boolean) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    if (failed) {
      queue.ready = false;
      failWaitingBundle(key, queue);
      return;
    }
    queue.ready = ready && socketConnected;
    if (queue.ready) {
      queue.sendBlocked = false;
      clearWait(queue);
      void flush(key, queue);
      return;
    }
    armWait(key, queue);
  },
  async reset() {
    socketConnected = false;
    const pending = [...queues.values()];
    for (const queue of pending) {
      queue.disposed = true;
      queue.ready = false;
      clearWait(queue);
      for (const item of queue.items) if (item.matchTimer) clearTimeout(item.matchTimer);
      queue.activeRequest?.controller.abort();
      for (const item of queue.items) item.message.imageUrlList?.forEach((url) => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); });
      queue.items = [];
      queue.snapshot = empty;
      queue.listeners.forEach((listener) => listener());
      queue.listeners.clear();
    }
    queues.clear();
    void flushChatCacheWrites().catch(() => {});
    await Promise.all(pending.map((queue) => queue.writes));
  },
  connected() { socketConnected = true; for (const queue of queues.values()) syncMatchMonitoring(queue); },
  refreshMonitoring(username: string, roomId: string) {
    const queue = queues.get(keyFor(username, roomId));
    if (queue) syncMatchMonitoring(queue);
  },
  disconnect() {
    socketConnected = false;
    for (const [key, queue] of queues) {
      queue.ready = false;
      syncMatchMonitoring(queue);
      const request = queue.activeRequest;
      if (request && !request.controller.signal.aborted) {
        request.controller.abort();
        if (queue.items.includes(request.item) && request.item.status === "sending") {
          request.item.status = "unknown";
          request.item.failedAt = Date.now();
          request.item.message = { ...request.item.message, state: "failed" };
          update(key, queue);
          Toast.show({ type: "error", message: "인터넷 연결을 확인한 후 다시 시도해 주세요." });
        }
      }
      armWait(key, queue);
    }
  },
  text(username: string, roomId: string, content: string) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    enqueue(key, queue, createPendingTextMessage({ senderUsername: username, chatRoomUUID: roomId, content }), []);
  },
  image(username: string, roomId: string, files: FileList) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    enqueue(
      key,
      queue,
      createPendingImageMessage({ senderUsername: username, chatRoomUUID: roomId, files }),
      Array.from(files),
    );
  },
  remove(username: string, roomId: string, id: string | number) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    const item = queue.items.find((entry) => entry.message.id === id);
    if (!item) return;
    if (item.matchTimer) clearTimeout(item.matchTimer);
    item.message.imageUrlList?.forEach((url) => { if (url.startsWith("blob:")) URL.revokeObjectURL(url); });
    queue.items = queue.items.filter((entry) => entry !== item);
    update(key, queue);
  },
  echo(username: string, roomId: string, message: Message) {
    const key = keyFor(username, roomId);
    const queue = roomQueue(key);
    if (message.clientId && message.senderUsername === username && message.chatRoomUUID === roomId) {
      for (const item of [...queue.items]) {
        if (item.status === "unknown" && item.message.clientId === message.clientId) this.remove(username, roomId, item.message.id);
      }
    }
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
    const item = queue.items.find((entry) => entry.message.id === failed.id && (entry.status === "failed" || entry.status === "unknown"));
    if (!item) return;
    if (queue.sendBlocked || item.message.imageUnavailable) return;
    queue.items = queue.items.filter((entry) => entry !== item);
    item.status = "waiting";
    delete item.failedAt;
    item.message = { ...item.message, state: "pending" };
    queue.items.push(item);
    update(key, queue);
    if (queue.ready) void flush(key, queue);
    else armWait(key, queue);
  },
};
