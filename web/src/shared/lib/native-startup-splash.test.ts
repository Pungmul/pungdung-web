import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSplashDismissal } from "../../../../native/src/core/navigation/useSplashDismissal";

vi.mock("../../../../native/node_modules/react", () => import("react"));

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("앱 시작 스플래시", () => {
  it("탭 응답이 없어도 대기 시작 후 8초에 화면을 연다", () => {
    const dismiss = vi.fn();
    const { rerender } = renderHook(() => useSplashDismissal(false, "/", dismiss));
    act(() => vi.advanceTimersByTime(7999));
    rerender();
    expect(dismiss).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("준비가 끝나는 즉시 스플래시를 닫고 남은 타이머를 취소한다", () => {
    const dismiss = vi.fn();
    const { rerender } = renderHook(ready => useSplashDismissal(ready, "/", dismiss), { initialProps: false });
    rerender(true);
    expect(dismiss).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(8000));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it.each(["/screen", "/chat/room", "/board"])("외부 링크로 %s에 진입하면 홈을 기다리지 않는다", path => {
    const dismiss = vi.fn();
    renderHook(() => useSplashDismissal(false, path, dismiss));
    expect(dismiss).toHaveBeenCalledTimes(1);
  });
});
