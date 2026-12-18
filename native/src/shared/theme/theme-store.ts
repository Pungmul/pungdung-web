import { isThemePreference, type ThemePreference } from "@pungdung/bridge-contract";

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

const key = "theme-preference";

export function createThemeStore(storage: Storage) {
  // undefined는 복원 중, null은 기존 WebView 설정을 아직 가져오지 않은 상태다.
  let preference: ThemePreference | null | undefined;
  const listeners = new Set<() => void>();

  function publish(next: ThemePreference | null) {
    preference = next;
    listeners.forEach((notify) => notify());
  }

  let pending = storage.getItem(key).then(
    (value) => publish(isThemePreference(value) ? value : null),
    () => publish("system"),
  );

  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    getSnapshot: () => preference,
    async setPreference(next: ThemePreference, mode: "initialize" | "change") {
      if (!isThemePreference(next) || (mode !== "initialize" && mode !== "change")) return false;
      const write = pending.then(async () => {
        if (next === preference || (mode === "initialize" && preference !== null)) return;
        await storage.setItem(key, next);
        publish(next);
      });
      pending = write.catch(() => {});
      return write.then(() => true, () => false);
    },
  };
}
