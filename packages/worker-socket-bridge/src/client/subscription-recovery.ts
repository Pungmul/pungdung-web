export const SUBSCRIPTION_RECOVERY_ATTEMPT_MS = 3_000;
export const SUBSCRIPTION_RECOVERY_ATTEMPT_LIMIT = 2;

export async function runSubscriptionRecovery(options: {
  attempts?: number;
  timeoutMs?: number;
  attempt: () => Promise<void>;
  signal?: AbortSignal;
}): Promise<void> {
  const attempts = options.attempts ?? SUBSCRIPTION_RECOVERY_ATTEMPT_LIMIT;
  const timeoutMs = options.timeoutMs ?? SUBSCRIPTION_RECOVERY_ATTEMPT_MS;
  let lastError: unknown = new Error("socket recovery failed");

  for (let index = 0; index < attempts; index += 1) {
    try {
      if (options.signal?.aborted) throw new Error("socket recovery cancelled");
      await withTimeout(options.attempt(), timeoutMs, options.signal);
      return;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      lastError = error;
    }
  }

  throw lastError;
}

export function withTimeout<T>(work: Promise<T>, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(new Error("socket recovery cancelled"));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("socket recovery timed out"));
    }, timeoutMs);
    work.then(
      (value) => { cleanup(); resolve(value); },
      (error: unknown) => { cleanup(); reject(error); }
    );
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
