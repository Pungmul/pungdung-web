import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reset: vi.fn(), cancel: vi.fn(), disconnect: vi.fn() }));
vi.mock("@/core/config/socket", () => ({ disconnectSocketManager: mocks.disconnect }));
vi.mock("@/features/chat", () => ({ chatSendQueue: { reset: mocks.reset }, cancelChatCacheWrites: mocks.cancel }));
import { resetClientSession } from "./reset-client-session";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset.mockResolvedValue(undefined);
  mocks.disconnect.mockResolvedValue(undefined);
});

it("대기 쓰기와 송신 큐를 중단하고 공유 소켓 종료를 요청한다", async () => {
  await resetClientSession();
  expect(mocks.cancel).toHaveBeenCalledOnce();
  expect(mocks.reset).toHaveBeenCalledOnce();
  expect(mocks.disconnect).toHaveBeenCalledWith(true);
});

it("소켓 종료를 확인할 수 없으면 정리 실패를 전달한다", async () => {
  mocks.disconnect.mockRejectedValue(new Error("socket shutdown failed"));
  await expect(resetClientSession()).rejects.toThrow("socket shutdown failed");
  expect(mocks.reset).toHaveBeenCalledOnce();
});
