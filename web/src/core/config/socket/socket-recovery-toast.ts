export const SOCKET_SUBSCRIPTION_RECOVERY_FAILED =
  "socket-subscription-recovery-failed";

export const SOCKET_RECOVERY_FAILURE_TOAST =
  "채팅 연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.";

export function nextSocketRecoveryToastState(input: {
  phase: string;
  error?: string | undefined;
  alreadyShown: boolean;
}): { show: boolean; alreadyShown: boolean } {
  if (input.phase === "connected") {
    return { show: false, alreadyShown: false };
  }
  if (
    input.phase === "failed" &&
    input.error === SOCKET_SUBSCRIPTION_RECOVERY_FAILED &&
    !input.alreadyShown
  ) {
    return { show: true, alreadyShown: true };
  }
  return { show: false, alreadyShown: input.alreadyShown };
}
