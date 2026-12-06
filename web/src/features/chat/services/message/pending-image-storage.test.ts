import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ withStore: vi.fn() }));
vi.mock("../../lib/indexed-db/open-chat-cache-db", () => ({ withChatCacheStore: mocks.withStore, isBrowser: () => true }));
import { savePendingQueue, type SavedQueue } from "./pending-image-storage";

it("여러 사진을 하나의 메시지 레코드에 원본 그대로 저장한다", async () => {
  const files = Array.from({ length: 7 }, (_, index) => ({ blob: new Blob([String(index)]), name: `${index}.png`, lastModified: 0 }));
  const queue: SavedQueue = {
    key: "pending:user:room",
    items: [{
      message: { id: "1", clientId: "1", senderUsername: "user", chatRoomUUID: "room", chatType: "IMAGE", content: null, imageUrlList: [], createdAt: "2026-01-01", state: "failed" },
      status: "failed", files,
    }],
  };
  const put = vi.fn();
  mocks.withStore.mockImplementation(async (_mode, operation) => { operation({ put, delete: vi.fn(), get: vi.fn().mockReturnValue({}) }); });
  await savePendingQueue(queue);
  expect(put).toHaveBeenCalledWith({ key: "pending:user:room:item:1", item: queue.items[0] });
  expect(put.mock.calls[0]?.[0].item.files).toHaveLength(7);
});
