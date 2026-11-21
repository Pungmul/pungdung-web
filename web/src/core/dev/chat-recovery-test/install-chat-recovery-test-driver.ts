import {
  chatHistoryTestControl,
  type ChatHistoryTestMode,
} from "./chat-history-test-control";
import {
  chatRecoveryTrace,
  type ChatRecoveryTraceEntry,
} from "./chat-recovery-trace";

export type ChatRecoveryTestDriverApi = {
  /** 보류는 HTTP 시작 전이다. 서버는 해제 뒤에야 내역 조회를 처리한다. */
  holdPoint: "before-request";
  getHistoryMode: () => ChatHistoryTestMode;
  setHistoryMode: (mode: ChatHistoryTestMode) => void;
  getTrace: () => ChatRecoveryTraceEntry[];
  clearTrace: () => void;
};

declare global {
  interface Window {
    __PUNGDUNG_CHAT_RECOVERY__?: ChatRecoveryTestDriverApi;
  }
}

export function installChatRecoveryTestDriver(): () => void {
  if (typeof window === "undefined") return () => {};

  const api: ChatRecoveryTestDriverApi = {
    holdPoint: "before-request",
    getHistoryMode: () => chatHistoryTestControl.getMode(),
    setHistoryMode: (mode) => chatHistoryTestControl.setMode(mode),
    getTrace: () => chatRecoveryTrace.snapshot(),
    clearTrace: () => chatRecoveryTrace.clear(),
  };
  window.__PUNGDUNG_CHAT_RECOVERY__ = api;
  return () => {
    if (window.__PUNGDUNG_CHAT_RECOVERY__ === api) {
      delete window.__PUNGDUNG_CHAT_RECOVERY__;
    }
  };
}
