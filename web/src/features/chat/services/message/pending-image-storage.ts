import { withChatCacheStore } from "../../lib/indexed-db/open-chat-cache-db";
import type { PendingMessage } from "../../types";

export type SendStatus = "waiting" | "sending" | "sent" | "failed" | "unknown";
export type SavedItem = {
  message: PendingMessage;
  status: SendStatus;
  files: { blob: Blob; name: string; lastModified: number }[];
  queuedAt?: number;
};
export type SavedQueue = { key: string; items: SavedItem[] };

export async function savePendingQueue(value: SavedQueue): Promise<void> {
  const result = await withChatCacheStore<IDBValidKey>("readwrite", (store) => store.put(value));
  if (result === undefined) throw new Error("IndexedDB unavailable");
}
