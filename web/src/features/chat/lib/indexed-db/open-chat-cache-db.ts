const DB_NAME = "pungdung-chat-cache";
const DB_VERSION = 1;
const STORE_NAME = "chat-cache";
const WRITE_BATCH_MS = 1_000;
let cacheGeneration = 0;
let clearing = false;

type PendingWrite = {
  execute: (store: IDBObjectStore) => void;
  complete: () => void;
  fail: (error: unknown) => void;
};
let pendingWrites: PendingWrite[] = [];
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let runningBatch: Promise<void> | null = null;

export function isBrowser() {
  return typeof window !== "undefined" && "indexedDB" in window;
}

export function openChatCacheDB(): Promise<IDBDatabase | null> {
  if (!isBrowser()) return Promise.resolve(null);

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runWriteBatch(batch: PendingWrite[]): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openChatCacheDB();
    if (!db) throw new Error("IndexedDB unavailable");
    const connection = db;
    await new Promise<void>((resolve, reject) => {
      const tx = connection.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("채팅 캐시 저장 취소"));
      tx.onerror = () => reject(tx.error ?? new Error("채팅 캐시 저장 실패"));
      try {
        for (const entry of batch) entry.execute(store);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
    for (const entry of batch) entry.complete();
  } catch (error) {
    for (const entry of batch) entry.fail(error);
    throw error;
  } finally {
    db?.close();
  }
}

export async function flushChatCacheWrites(): Promise<void> {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  let firstError: unknown;
  while (runningBatch || pendingWrites.length > 0) {
    if (!runningBatch) {
      const batch = pendingWrites;
      pendingWrites = [];
      const current = runWriteBatch(batch);
      runningBatch = current;
      void current.finally(() => {
        if (runningBatch === current) runningBatch = null;
      }).catch(() => {});
    }
    try {
      await runningBatch;
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError) throw firstError;
}

function enqueueWrite<T>(fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  if (!isBrowser() || clearing) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    let result: T;
    pendingWrites.push({
      execute: (store) => {
        const request = fn(store);
        request.onsuccess = () => { result = request.result; };
      },
      complete: () => resolve(result),
      fail: reject,
    });
    if (!writeTimer) {
      writeTimer = setTimeout(() => { void flushChatCacheWrites().catch(() => {}); }, WRITE_BATCH_MS);
    }
  });
}

export async function withChatCacheStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  if (mode === "readwrite") return enqueueWrite(fn);
  const generation = cacheGeneration;
  if (clearing) return undefined;
  await flushChatCacheWrites();
  const db = await openChatCacheDB();
  if (!db) return undefined;
  if (clearing || generation !== cacheGeneration) { db.close(); return undefined; }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const req = fn(tx.objectStore(STORE_NAME));
    let result: T;
    req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => { db.close(); resolve(result); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error("채팅 캐시 조회 취소")); };
    tx.onerror = () => { db.close(); reject(tx.error ?? new Error("채팅 캐시 조회 실패")); };
  });
}

export async function clearChatCache(): Promise<void> {
  cacheGeneration += 1;
  clearing = true;
  try {
    await flushChatCacheWrites().catch(() => {});
    const db = await openChatCacheDB();
    if (!db) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error ?? new Error("채팅 캐시 삭제 실패")); };
      tx.onerror = () => { db.close(); reject(tx.error ?? new Error("채팅 캐시 삭제 실패")); };
    });
  } finally {
    clearing = false;
  }
}
