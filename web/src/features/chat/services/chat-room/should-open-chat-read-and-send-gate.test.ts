import { describe, expect, it } from "vitest";

import { shouldOpenChatReadAndSendGate } from "./should-open-chat-read-and-send-gate";

const ready = {
  holdRealtime: false,
  isBufferFlushed: true,
  isRoomInfoReady: true,
  hasMessages: true,
  isEntrySnapshotCaptured: true,
};

describe("shouldOpenChatReadAndSendGate", () => {
  it("방 정보의 읽음 위치를 확정하면 연다", () => {
    expect(shouldOpenChatReadAndSendGate(ready)).toBe(true);
  });

  it("채팅방 정보가 끝나기 전에는 열지 않는다", () => {
    expect(shouldOpenChatReadAndSendGate({ ...ready, isRoomInfoReady: false })).toBe(false);
  });

  it("메시지가 있는데 읽음 위치를 못 잡았으면 열지 않는다", () => {
    expect(shouldOpenChatReadAndSendGate({ ...ready, isEntrySnapshotCaptured: false })).toBe(false);
  });

  it("메시지가 없으면 방 정보만으로 연다", () => {
    expect(
      shouldOpenChatReadAndSendGate({
        ...ready,
        hasMessages: false,
        isEntrySnapshotCaptured: false,
      })
    ).toBe(true);
  });

  it("복구 중이거나 수신 버퍼를 아직 목록에 넣지 않았으면 열지 않는다", () => {
    expect(shouldOpenChatReadAndSendGate({ ...ready, holdRealtime: true })).toBe(false);
    expect(shouldOpenChatReadAndSendGate({ ...ready, isBufferFlushed: false })).toBe(false);
  });
});
