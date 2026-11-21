import { afterEach, describe, expect, it, vi } from "vitest";

import { chatHistoryTestControl } from "@/core/dev/chat-recovery-test/chat-history-test-control";

import { loadChatLogs } from "./load-chat-logs.api";

vi.mock("@/core/api/client", () => ({
  withResponseMapper: vi.fn(async () => ({ messages: [{ id: 1 }], hasMore: false, nextCursor: null })),
  clientApiRequest: vi.fn(),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  chatHistoryTestControl.setMode("pass");
});

describe("loadChatLogs 테스트 제어", () => {
  it("일반 빌드에서는 보류 모드여도 조회를 실행한다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOCKET_TEST", "");
    chatHistoryTestControl.setMode("hold");
    await expect(loadChatLogs("room-1", undefined, 20)).resolves.toMatchObject({
      messages: [{ id: 1 }],
    });
  });

  it("테스트 빌드에서는 해제 전에 조회를 시작하지 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOCKET_TEST", "1");
    const { withResponseMapper } = await import("@/core/api/client");
    vi.mocked(withResponseMapper).mockClear();
    chatHistoryTestControl.setMode("hold");
    const pending = loadChatLogs("room-1", undefined, 20);
    await Promise.resolve();
    expect(withResponseMapper).not.toHaveBeenCalled();
    chatHistoryTestControl.setMode("pass");
    await expect(pending).resolves.toMatchObject({ messages: [{ id: 1 }] });
    expect(withResponseMapper).toHaveBeenCalledOnce();
  });
});
