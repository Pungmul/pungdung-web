import { openChatCacheDB } from "../../lib/indexed-db/open-chat-cache-db";
import type { PendingMessage } from "../../types";

export type SendStatus = "waiting" | "sending" | "sent" | "failed" | "unknown";
export type SavedItem = {
  message: PendingMessage;
  status: SendStatus;
  files: { blob: Blob; name: string; lastModified: number }[];
  queuedAt?: number;
};
export type SavedQueue = { key: string; items: SavedItem[] };

const MAX_FAILED_IMAGES = 5;

export function limitFailedImages(queues: SavedQueue[]): SavedQueue[] {
  const failed = queues.flatMap((queue) => queue.items
    .filter((item) => (item.status === "failed" || item.status === "unknown") && item.message.chatType === "IMAGE" && item.files.length > 0)
    .map((item) => ({ queue, item }))
  ).sort((a, b) =>
    (b.item.queuedAt ?? (Date.parse(b.item.message.createdAt) || 0)) -
    (a.item.queuedAt ?? (Date.parse(a.item.message.createdAt) || 0))
  );
  let remaining = MAX_FAILED_IMAGES;
  const trimmed = new Map<SavedItem, SavedItem>();
  for (const { item } of failed) {
    const keep = Math.min(remaining, item.files.length);
    remaining -= keep;
    if (keep < item.files.length) {
      trimmed.set(item, { ...item, files: keep ? item.files.slice(-keep) : [], message: { ...item.message, imageUnavailable: true } });
    }
  }
  return queues.map((queue) => ({ ...queue, items: queue.items.map((item) => trimmed.get(item) ?? item) }));

}

export async function savePendingQueue(value: SavedQueue): Promise<void> {
  const db = await openChatCacheDB();
  if (!db) throw new Error("IndexedDB unavailable");
  return new Promise((resolve, reject) => {
    const tx = db.transaction("chat-cache", "readwrite");
    const store = tx.objectStore("chat-cache");
    const request = store.getAll();
    request.onsuccess = () => {
      const queues = (request.result as { key?: unknown; items?: unknown }[])
        .filter((entry): entry is SavedQueue => typeof entry.key === "string" && entry.key.startsWith("pending:") && Array.isArray(entry.items))
        .filter((entry) => entry.key !== value.key);
      for (const queue of limitFailedImages([...queues, value])) store.put(queue);
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("IndexedDB transaction aborted")); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("IndexedDB transaction failed")); };
  });
}
