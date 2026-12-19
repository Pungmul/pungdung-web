import { THEME_EVENT } from "@pungdung/bridge-contract";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useThemePreference } from "@/shared/hooks/useThemePreference";
import { setNativeThemePreference } from "@/shared/lib/native-app-info";

import { ThemePreferenceInitializer } from "./ThemePreferenceInitializer";

vi.mock("next/navigation", () => ({ usePathname: () => "/my-page" }));
vi.mock("@/shared/lib/native-app-info", () => ({ setNativeThemePreference: vi.fn() }));

describe("웹뷰와 웹의 테마 동기화", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    localStorage.setItem("theme-preference", "light");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    delete window.__pungdungTheme;
    document.documentElement.removeAttribute("data-theme");
    document.cookie = "theme-preference=; path=/; max-age=0";
    localStorage.removeItem("theme-preference");
  });

  it("앱 초기값이 비어 있을 때만 기존 쿠키를 우선해 이전한다", () => {
    window.__pungdungTheme = { preference: null, effectiveTheme: "light" };
    document.cookie = "theme-preference=dark; path=/";
    render(<ThemePreferenceInitializer />);
    expect(setNativeThemePreference).toHaveBeenCalledWith("dark", "initialize");
  });

  it("웹뷰는 앱에서 확정한 색을 적용하고 기기 설정 선택을 유지한다", () => {
    window.__pungdungTheme = { preference: "system", effectiveTheme: "dark" };
    render(<ThemePreferenceInitializer />);
    const { result } = renderHook(useThemePreference);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(result.current.preference).toBe("system");
    act(() => {
      window.__pungdungTheme = { preference: "system", effectiveTheme: "light" };
      window.dispatchEvent(new Event(THEME_EVENT));
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(result.current.effectiveTheme).toBe("light");
    expect(document.cookie).toContain("theme-preference=system");
    expect(setNativeThemePreference).not.toHaveBeenCalled();
  });

  it("앱 저장 실패 시 웹 저장소로 우회하지 않고 다시 선택할 수 있다", async () => {
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
    window.__pungdungTheme = { preference: "light", effectiveTheme: "light" };
    vi.mocked(setNativeThemePreference).mockResolvedValueOnce("failed").mockResolvedValueOnce("done");
    const { result } = renderHook(useThemePreference);
    await act(() => result.current.setPreference("dark"));
    expect(result.current.saveFailed).toBe(true);
    await act(() => result.current.setPreference("dark"));
    expect(result.current.saveFailed).toBe(false);
    expect(setNativeThemePreference).toHaveBeenCalledWith("dark", "change");
    expect(localStorage.getItem("theme-preference")).toBe("light");
  });

  it.each(["웹", "PWA", "외부 RN 브라우저"])("%s는 쿠키와 로컬 저장소에 선택한 테마를 기록한다", async (host) => {
    vi.stubGlobal("navigator", { userAgent: "Mobile Safari", standalone: host === "PWA" });
    if (host === "외부 RN 브라우저") vi.stubGlobal("ReactNativeWebView", { postMessage: vi.fn() });
    const { result } = renderHook(useThemePreference);
    await act(() => result.current.setPreference("dark"));
    expect(localStorage.getItem("theme-preference")).toBe("dark");
    expect(document.cookie).toContain("theme-preference=dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(setNativeThemePreference).not.toHaveBeenCalled();
  });
});
