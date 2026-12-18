import { MAX_TOAST_COUNT, type ToastCommand, type ToastItem } from "@pungdung/bridge-contract";

export function createToastStore() {
  let items: ToastItem[] = [];
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function publish(next: ToastItem[]) {
    for (const [id, timer] of timers) {
      if (!next.some(item => item.id === id)) {
        clearTimeout(timer);
        timers.delete(id);
      }
    }
    items = next;
    listeners.forEach(notify => notify());
  }

  function hide(id?: string) {
    publish(id ? items.filter(item => item.id !== id) : []);
  }

  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    getSnapshot: () => items,
    hide,
    update(command: ToastCommand) {
      if (command?.action === "hide") {
        if (command.id === undefined || typeof command.id === "string") hide(command.id);
        return;
      }
      if (command?.action !== "show") return;
      const toast = command.toast;
      if (!toast || typeof toast.id !== "string" || !toast.id ||
          typeof toast.message !== "string" || !toast.message.trim() ||
          !["success", "error", "warning", "info"].includes(toast.type) ||
          !Number.isFinite(toast.duration) || toast.duration < 0 ||
          items.some(item => item.id === toast.id)) return;

      publish([...items, toast].slice(-MAX_TOAST_COUNT));
      if (toast.duration > 0) {
        timers.set(toast.id, setTimeout(() => hide(toast.id), toast.duration));
      }
    },
  };
}

export const nativeToasts = createToastStore();
