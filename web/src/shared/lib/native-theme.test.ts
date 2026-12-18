import { resolveEffectiveTheme } from "@pungdung/bridge-contract";
import { describe, expect, it, vi } from "vitest";

import { createThemeStore } from "../../../../native/src/shared/theme/theme-store";

describe("앱 테마 저장소", () => {
  it("저장된 다크 모드는 늦게 도착한 웹 초기값으로 덮어쓰지 않는다", async () => {
    const storage = { getItem: async () => "dark", setItem: vi.fn() };
    const store = createThemeStore(storage);
    expect(store.getSnapshot()).toBeUndefined();
    await store.setPreference("light", "initialize");
    expect(store.getSnapshot()).toBe("dark");
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("여러 웹뷰가 동시에 초기화해도 한 번만 이전하고 사용자가 고른 값을 유지한다", async () => {
    const storage = { getItem: async () => null, setItem: vi.fn() };
    const store = createThemeStore(storage);
    await Promise.all([
      store.setPreference("dark", "initialize"),
      store.setPreference("light", "initialize"),
      store.setPreference("system", "change"),
      store.setPreference("dark", "initialize"),
    ]);
    expect(storage.setItem.mock.calls).toEqual([["theme-preference", "dark"], ["theme-preference", "system"]]);
    expect(store.getSnapshot()).toBe("system");
  });

  it("저장에 실패하면 기존 테마를 유지하고 다시 저장할 수 있다", async () => {
    const storage = { getItem: async () => "light", setItem: vi.fn().mockRejectedValueOnce(new Error()) };
    const store = createThemeStore(storage);
    expect(await store.setPreference("dark", "change")).toBe(false);
    expect(store.getSnapshot()).toBe("light");
    expect(await store.setPreference("dark", "change")).toBe(true);
    expect(store.getSnapshot()).toBe("dark");
  });

  it("기기 설정을 선택한 경우에만 시스템 테마를 따른다", () => {
    expect(resolveEffectiveTheme("system", true)).toBe("dark");
    expect(resolveEffectiveTheme("system", false)).toBe("light");
    expect(resolveEffectiveTheme("dark", false)).toBe("dark");
    expect(resolveEffectiveTheme("light", true)).toBe("light");
  });
});
