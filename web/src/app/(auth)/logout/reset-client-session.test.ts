import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reset: vi.fn(), clear: vi.fn(), disconnect: vi.fn() }));
vi.mock("@/core/config/socket", () => ({ disconnectSocketManager: mocks.disconnect }));
vi.mock("@/features/chat", () => ({ chatSendQueue: { reset: mocks.reset }, clearChatCache: mocks.clear }));
import { resetClientSession } from "./reset-client-session";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.reset.mockResolvedValue(undefined);
  mocks.clear.mockResolvedValue(undefined);
  mocks.disconnect.mockResolvedValue(undefined);
});

it("큐의 진행 중 저장이 끝난 뒤 채팅 캐시를 비우고 소켓을 종료한다", async () => {
  let finish = () => {};
  mocks.reset.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
  const cleanup = resetClientSession();
  expect(mocks.disconnect).toHaveBeenCalledOnce();
  expect(mocks.clear).not.toHaveBeenCalled();
  finish();
  await cleanup;
  expect(mocks.clear).toHaveBeenCalledOnce();
});
