export const CHAT_HISTORY_TEST_FAILURE_CODE = "CHAT_HISTORY_TEST_FAILURE";

export type ChatHistoryTestMode = "pass" | "hold" | "fail";

export class ChatHistoryTestError extends Error {
  readonly code = CHAT_HISTORY_TEST_FAILURE_CODE;

  constructor() {
    super("테스트 채팅 내역 실패");
    this.name = "ChatHistoryTestError";
  }
}

type Waiter = {
  signal: AbortSignal | undefined;
  settled: boolean;
  resume: () => void;
  reject: (error: unknown) => void;
  onAbort: () => void;
};

function abortReason(signal: AbortSignal | undefined): unknown {
  if (signal && signal.reason !== undefined) return signal.reason;
  return new DOMException("The operation was aborted.", "AbortError");
}

/**
 * 채팅 내역 조회를 서버로 보내기 전에 통과·보류·실패시킨다.
 * 보류를 풀면 같은 취소 신호로 실제 요청을 시작한다.
 */
export function createChatHistoryTestControl() {
  let mode: ChatHistoryTestMode = "pass";
  const waiters = new Set<Waiter>();

  const finish = (waiter: Waiter, settle: () => void) => {
    if (waiter.settled) return;
    waiter.settled = true;
    waiter.signal?.removeEventListener("abort", waiter.onAbort);
    waiters.delete(waiter);
    settle();
  };

  return {
    holdPoint: "before-request" as const,
    getMode(): ChatHistoryTestMode {
      return mode;
    },
    setMode(next: ChatHistoryTestMode) {
      mode = next;
      if (next === "hold") return;
      for (const waiter of [...waiters]) {
        if (next === "pass") finish(waiter, waiter.resume);
        else finish(waiter, () => waiter.reject(new ChatHistoryTestError()));
      }
    },
    beforeRequest(signal?: AbortSignal): Promise<void> {
      if (signal?.aborted) return Promise.reject(abortReason(signal));
      if (mode === "pass") return Promise.resolve();
      if (mode === "fail") return Promise.reject(new ChatHistoryTestError());

      return new Promise((resolve, reject) => {
        const waiter: Waiter = {
          signal,
          settled: false,
          resume: resolve,
          reject,
          onAbort: () => finish(waiter, () => reject(abortReason(signal))),
        };
        waiters.add(waiter);
        signal?.addEventListener("abort", waiter.onAbort, { once: true });
        if (signal?.aborted) {
          waiter.onAbort();
          return;
        }
        if (mode === "pass") finish(waiter, waiter.resume);
        else if (mode === "fail") finish(waiter, () => waiter.reject(new ChatHistoryTestError()));
      });
    },
  };
}

export type ChatHistoryTestControl = ReturnType<typeof createChatHistoryTestControl>;

export const chatHistoryTestControl = createChatHistoryTestControl();
