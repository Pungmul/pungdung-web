import { flushChatCacheWrites, isBrowser, withChatCacheStore } from "../../lib/indexed-db/open-chat-cache-db";
import type { PendingMessage } from "../../types";

export type SendStatus = "waiting" | "sending" | "sent" | "failed" | "unknown";
export type SavedItem = {
  message: PendingMessage;
  status: SendStatus;
  files: { blob: Blob; name: string; lastModified: number }[];
  queuedAt?: number;
};
export type SavedQueue = { key: string; items: SavedItem[] };
type SavedRecord = { key: string; item: SavedItem };
const prefixFor = (key: string) => `${key}:item:`;
const itemKey = (key: string, id: string | number) => `${prefixFor(key)}${encodeURIComponent(String(id))}`;

export async function loadPendingQueue(key: string): Promise<SavedQueue | undefined> {
  await flushChatCacheWrites();
  const migration = withChatCacheStore("readwrite", (store) => {
      const request = store.get(key);
      request.onsuccess = () => {
        const legacy = request.result as SavedQueue | undefined;
        if (!legacy?.items) return;
        for (const item of legacy.items) {
          const recordKey = itemKey(key, item.message.id);
          const existing = store.get(recordKey);
          existing.onsuccess = () => {
            if (existing.result === undefined) store.put({ key: recordKey, item });
          };
        }
        store.delete(key);
      };
      return request;
  });
  await Promise.all([migration, flushChatCacheWrites()]);
  const prefix = prefixFor(key);
  const records = await withChatCacheStore<SavedRecord[]>("readonly", (store) => store.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));
  return { key, items: (records ?? []).map(({ item }) => item).sort((a, b) => (a.queuedAt ?? (Date.parse(a.message.createdAt) || 0)) - (b.queuedAt ?? (Date.parse(b.message.createdAt) || 0))) };
}

export async function savePendingQueue(value: SavedQueue, removed: (string | number)[] = [], existingIds: ReadonlySet<string> = new Set()): Promise<void> {
  if (!value.items.length && !removed.length) return;
  if (!isBrowser()) throw new Error("IndexedDB unavailable");
  await withChatCacheStore<unknown>("readwrite", (store) => {
    for (const item of value.items) {
      const id = String(item.message.id);
      const recordKey = itemKey(value.key, id);
      if (!existingIds.has(id)) {
        store.put({ key: recordKey, item });
        continue;
      }
      const existing = store.get(recordKey);
      existing.onsuccess = () => {
        if (existing.result !== undefined) store.put({ key: recordKey, item });
      };
    }
    for (const id of removed) store.delete(itemKey(value.key, id));
    return store.get(value.key);
  });
}
