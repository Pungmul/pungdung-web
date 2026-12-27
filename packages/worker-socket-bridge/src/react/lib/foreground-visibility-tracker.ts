import type { StateCheckTrigger } from "./socket-recovery-policy";

export function createForegroundVisibilityTracker(
  debounceMs: number,
  onForegroundCheck: (trigger: StateCheckTrigger) => void
) {
  let checked = false;
  let pending: { trigger: StateCheckTrigger } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const handleBackground = () => {
    checked = false;
    pending = null;
    clearTimeout(timer);
    timer = undefined;
  };

  const scheduleCheck = (trigger: StateCheckTrigger) => {
    if (checked || document.hidden) {
      return;
    }
    if (pending) {
      pending.trigger = trigger;
      return;
    }

    const request = { trigger };
    pending = request;
    const flush = () => {
      if (pending !== request) {
        return;
      }
      pending = null;
      timer = undefined;
      if (document.hidden) {
        return;
      }
      checked = true;
      onForegroundCheck(request.trigger);
    };

    if (debounceMs <= 0) {
      queueMicrotask(flush);
    } else {
      timer = setTimeout(flush, debounceMs);
    }
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      handleBackground();
      return;
    }
    scheduleCheck("visibilitychange");
  };

  const handlePageShow = () => scheduleCheck("pageshow");

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", handleBackground);
  window.addEventListener("pageshow", handlePageShow);

  const dispose = () => {
    handleBackground();
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", handleBackground);
    window.removeEventListener("pageshow", handlePageShow);
  };

  return { scheduleCheck, dispose };
}
