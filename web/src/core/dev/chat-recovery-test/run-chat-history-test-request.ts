import { ClientApiError } from "@/core/api/client/client-api-error";

import {
  type ChatHistoryTestControl,
  ChatHistoryTestError,
} from "./chat-history-test-control";
import {
  type ChatRecoveryTraceDetail,
  type ChatRecoveryTraceEvent,
  recordChatRecoveryEvent,
} from "./chat-recovery-trace";

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function failureSource(error: unknown, signal?: AbortSignal): string {
  if (error instanceof ChatHistoryTestError) return "test-driver";
  if (signal?.aborted) return "abort";
  if (error instanceof ClientApiError) return "http";
  return "unknown";
}

export async function runChatHistoryTestRequest<T>(options: {
  enabled: boolean;
  control: ChatHistoryTestControl;
  signal?: AbortSignal;
  detail: ChatRecoveryTraceDetail;
  request: () => Promise<T>;
  successDetail: (result: T) => ChatRecoveryTraceDetail;
  record?: (event: ChatRecoveryTraceEvent) => void;
}): Promise<T> {
  if (!options.enabled) return options.request();

  const record = options.record ?? recordChatRecoveryEvent;
  const fail = (error: unknown): never => {
    record({
      kind: "history.fail",
      detail: {
        ...options.detail,
        source: failureSource(error, options.signal),
        errorName: errorName(error),
      },
    });
    throw error;
  };

  record({
    kind: "history.start",
    detail: {
      ...options.detail,
      mode: options.control.getMode(),
      holdPoint: options.control.holdPoint,
    },
  });

  try {
    await options.control.beforeRequest(options.signal);
  } catch (error) {
    fail(error);
  }

  record({ kind: "history.http", detail: { ...options.detail } });

  try {
    const result = await options.request();
    record({ kind: "history.success", detail: options.successDetail(result) });
    return result;
  } catch (error) {
    return fail(error);
  }
}
