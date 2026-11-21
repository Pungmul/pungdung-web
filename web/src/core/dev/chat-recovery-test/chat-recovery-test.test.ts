import { afterEach, describe, expect, it, vi } from "vitest";

import { ClientApiError } from "@/core/api/client/client-api-error";

import {
  CHAT_RECOVERY_TRACE_LIMIT,
  chatRecoveryTrace,
  createChatRecoveryTrace,
  recordChatRecoveryEvent,
} from "./chat-recovery-trace";
import { createChatHistoryTestControl } from "./chat-history-test-control";
import { runChatHistoryTestRequest } from "./run-chat-history-test-request";

afterEach(() => {
  vi.unstubAllEnvs();
  chatRecoveryTrace.clear();
});

describe("채팅 내역 테스트 제어", () => {
  it("보류 중에는 실제 요청을 시작하지 않고 해제 후 한 번 호출한다", async () => {
    const control = createChatHistoryTestControl();
    const request = vi.fn().mockResolvedValue({ messages: [] });
    const events: string[] = [];
    control.setMode("hold");

    const pending = runChatHistoryTestRequest({
      enabled: true,
      control,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request,
      successDetail: () => ({ roomId: "room-1", messageCount: 0 }),
      record: (event) => events.push(event.kind),
    });

    await Promise.resolve();
    expect(request).not.toHaveBeenCalled();
    control.setMode("pass");
    await expect(pending).resolves.toEqual({ messages: [] });
    expect(request).toHaveBeenCalledOnce();
    expect(events).toEqual(["history.start", "history.http", "history.success"]);
  });

  it("보류 중 취소하면 실제 요청 없이 거절하고 이후 해제도 요청하지 않는다", async () => {
    const control = createChatHistoryTestControl();
    const request = vi.fn().mockResolvedValue("page");
    const controller = new AbortController();
    control.setMode("hold");
    const pending = runChatHistoryTestRequest({
      enabled: true,
      control,
      signal: controller.signal,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request,
      successDetail: () => ({ messageCount: 0 }),
    });
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejected;
    control.setMode("pass");
    expect(request).not.toHaveBeenCalled();
  });

  it("테스트 실패는 HTTP 실패와 구분되고 서버 요청을 만들지 않는다", async () => {
    const control = createChatHistoryTestControl();
    const request = vi.fn().mockRejectedValue(new ClientApiError({
      message: "네트워크 요청에 실패했습니다.",
      status: 0,
      code: "NETWORK_ERROR",
    }));
    const events: Array<{ kind: string; source: string | number | boolean | null | undefined }> = [];
    control.setMode("fail");

    await expect(runChatHistoryTestRequest({
      enabled: true,
      control,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request,
      successDetail: () => ({ messageCount: 0 }),
      record: (event) => events.push({ kind: event.kind, source: event.detail?.source }),
    })).rejects.toMatchObject({ name: "ChatHistoryTestError", code: "CHAT_HISTORY_TEST_FAILURE" });

    expect(request).not.toHaveBeenCalled();
    expect(events).toEqual([
      { kind: "history.start", source: undefined },
      { kind: "history.fail", source: "test-driver" },
    ]);
  });

  it("실제 요청의 HTTP 실패는 test-driver가 아닌 http로 기록한다", async () => {
    const control = createChatHistoryTestControl();
    const events: Array<string | number | boolean | null | undefined> = [];
    await expect(runChatHistoryTestRequest({
      enabled: true,
      control,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request: () => Promise.reject(new ClientApiError({
        message: "네트워크 요청에 실패했습니다.",
        status: 0,
        code: "NETWORK_ERROR",
      })),
      successDetail: () => ({ messageCount: 0 }),
      record: (event) => events.push(event.detail?.source),
    })).rejects.toBeInstanceOf(ClientApiError);
    expect(events).toContain("http");
  });

  it("제어가 꺼져 있으면 보류 모드여도 바로 요청한다", async () => {
    const control = createChatHistoryTestControl();
    const request = vi.fn().mockResolvedValue("page");
    control.setMode("hold");
    await expect(runChatHistoryTestRequest({
      enabled: false,
      control,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request,
      successDetail: () => ({ messageCount: 0 }),
    })).resolves.toBe("page");
    expect(request).toHaveBeenCalledOnce();
  });

  it("다른 제어 인스턴스의 보류는 이 클라이언트의 요청을 막지 않는다", async () => {
    const held = createChatHistoryTestControl();
    const current = createChatHistoryTestControl();
    const request = vi.fn().mockResolvedValue("page");
    held.setMode("hold");
    await expect(runChatHistoryTestRequest({
      enabled: true,
      control: current,
      detail: { roomId: "room-1", beforeId: null, size: 20 },
      request,
      successDetail: () => ({ messageCount: 0 }),
      record: () => {},
    })).resolves.toBe("page");
    expect(request).toHaveBeenCalledOnce();
  });
});

describe("채팅 복구 관찰 기록", () => {
  it("상한을 넘기면 오래된 기록을 버린다", () => {
    const trace = createChatRecoveryTrace();
    for (let index = 0; index < CHAT_RECOVERY_TRACE_LIMIT + 1; index += 1) {
      trace.record({ kind: "buffer.hold", detail: { heldCount: index } });
    }
    const snapshot = trace.snapshot();
    expect(snapshot).toHaveLength(CHAT_RECOVERY_TRACE_LIMIT);
    expect(snapshot[0]?.detail.heldCount).toBe(1);
  });

  it("테스트 플래그가 없으면 공유 기록에 남기지 않는다", () => {
    vi.stubEnv("NEXT_PUBLIC_SOCKET_TEST", "");
    recordChatRecoveryEvent({
      kind: "send.request",
      detail: { roomId: "room-1", chatType: "TEXT" },
    });
    expect(chatRecoveryTrace.snapshot()).toEqual([]);
  });
});
