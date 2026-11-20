export const SUBSCRIPTION_RECOVERY_ATTEMPT_MS = 3_000;
export const SUBSCRIPTION_RECOVERY_ATTEMPT_LIMIT = 2;

export async function runSubscriptionRecovery(options: {
  attempts?: number;
  timeoutMs?: number;
  attempt: () => Promise<void>;
}): Promise<void> {
  const attempts = options.attempts ?? SUBSCRIPTION_RECOVERY_ATTEMPT_LIMIT;
  const timeoutMs = options.timeoutMs ?? SUBSCRIPTION_RECOVERY_ATTEMPT_MS;
  let lastError: unknown = new Error("socket recovery failed");

  for (let index = 0; index < attempts; index += 1) {
    try {
      await withTimeout(options.attempt(), timeoutMs);
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

export function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("socket recovery timed out"));
    }, timeoutMs);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}
