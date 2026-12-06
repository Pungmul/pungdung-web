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
