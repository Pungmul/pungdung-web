import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ withStore: vi.fn() }));
vi.mock("../../lib/indexed-db/open-chat-cache-db", () => ({ withChatCacheStore: mocks.withStore }));
import { savePendingQueue, type SavedQueue } from "./pending-image-storage";

it("여러 장의 실패 사진을 개수 제한 없이 원본 그대로 저장한다", async () => {
  const files = Array.from({ length: 7 }, (_, index) => ({ blob: new Blob([String(index)]), name: `${index}.png`, lastModified: 0 }));
  const queue: SavedQueue = {
    key: "pending:user:room",
    items: [{
      message: { id: "1", clientId: "1", senderUsername: "user", chatRoomUUID: "room", chatType: "IMAGE", content: null, imageUrlList: [], createdAt: "2026-01-01", state: "failed" },
      status: "failed", files,
    }],
  };
  const put = vi.fn().mockReturnValue({});
  mocks.withStore.mockImplementation(async (_mode, operation) => { operation({ put }); return queue.key; });
  await savePendingQueue(queue);
  expect(put).toHaveBeenCalledWith(queue);
  expect(put.mock.calls[0]?.[0].items[0].files).toHaveLength(7);
});
