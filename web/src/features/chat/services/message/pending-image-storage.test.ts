import { describe, expect, it } from "vitest";

import { limitFailedImages, type SavedItem, type SavedQueue } from "./pending-image-storage";

function image(id: string, date: string, count = 1, status: SavedItem["status"] = "failed"): SavedItem {
  return {
    message: { id, clientId: id, senderUsername: "user", chatRoomUUID: "room", chatType: "IMAGE", content: null, imageUrlList: [], createdAt: date, state: "failed" },
    status,
    files: Array.from({ length: count }, (_, index) => ({ blob: new Blob([id]), name: `${index}.png`, lastModified: 0 })),
  };
}

describe("limitFailedImages", () => {
  it("keeps only the newest five failed photos across rooms and preserves failed messages", () => {
    const queues: SavedQueue[] = [
      { key: "pending:user:a", items: [image("old", "2026-01-01"), image("new", "2026-01-03", 3)] },
      { key: "pending:user:b", items: [image("middle", "2026-01-02", 2)] },
    ];
    const result = limitFailedImages(queues);
    expect(result[0]?.items[0]).toMatchObject({ files: [], message: { id: "old", state: "failed", imageUnavailable: true } });
    expect(result[0]?.items[1]?.files).toHaveLength(3);
    expect(result[1]?.items[0]?.files).toHaveLength(2);
  });

  it("counts unknown outcomes as failed photos", () => {
    const [queue] = limitFailedImages([{ key: "pending:user:a", items: [image("older", "2026-01-01", 2), image("unknown", "2026-01-02", 4, "unknown")] }]);
    expect(queue?.items[0]?.files).toHaveLength(1);
    expect(queue?.items[0]?.message.imageUnavailable).toBe(true);
    expect(queue?.items[1]?.files).toHaveLength(4);
  });

  it("keeps at most five failed photos without making a partially retained message retryable", () => {
    const [queue] = limitFailedImages([{ key: "pending:user:a", items: [image("active", "2026-01-03", 6, "sending"), image("too-large", "2026-01-02", 6)] }]);
    expect(queue?.items[0]?.files).toHaveLength(6);
    expect(queue?.items[1]?.files).toHaveLength(5);
    expect(queue?.items[1]?.message.imageUnavailable).toBe(true);
  });
});
