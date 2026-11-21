const REQUEST_TIMEOUT_MS = 3_000;
const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000];

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("reconciliation cancelled"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("reconciliation cancelled"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchForegroundWithRetry<T>(options: {
  fetch: (signal: AbortSignal) => Promise<T>;
  signal: AbortSignal;
  onFailure: (final: boolean) => void;
}): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const timeoutController = new AbortController();
    const abortTimeout = () => timeoutController.abort();
    options.signal.addEventListener("abort", abortTimeout, { once: true });
    try {
      if (options.signal.aborted) throw new Error("reconciliation cancelled");
      return await Promise.race([
        options.fetch(timeoutController.signal),
        wait(REQUEST_TIMEOUT_MS, timeoutController.signal).then(() => {
          throw new Error("chat history request timed out");
        }),
      ]);
    } catch (error) {
      timeoutController.abort();
      if (options.signal.aborted) throw error;
      const delay = RETRY_DELAYS_MS[attempt];
      options.onFailure(delay === undefined);
      if (delay === undefined) throw error;
      await wait(delay, options.signal);
    } finally {
      options.signal.removeEventListener("abort", abortTimeout);
      timeoutController.abort();
    }
  }
}
