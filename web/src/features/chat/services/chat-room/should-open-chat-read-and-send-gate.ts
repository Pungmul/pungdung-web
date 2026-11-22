/**
 * 한 복구 주기에서 읽음 신호와 전송을 열지 판정한다.
 * 채팅방 정보로 읽음 위치를 확정한 뒤에만 연다.
 * 기기 저장본 읽기와 이전 페이지 요청은 조건에 넣지 않는다.
 */
export function shouldOpenChatReadAndSendGate(input: {
  holdRealtime: boolean;
  isBufferFlushed: boolean;
  isRoomInfoReady: boolean;
  hasMessages: boolean;
  isEntrySnapshotCaptured: boolean;
}): boolean {
  if (input.holdRealtime || !input.isBufferFlushed || !input.isRoomInfoReady) {
    return false;
  }
  if (input.hasMessages && !input.isEntrySnapshotCaptured) {
    return false;
  }
  return true;
}
