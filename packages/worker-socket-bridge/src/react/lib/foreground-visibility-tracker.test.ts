import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createForegroundVisibilityTracker } from "./foreground-visibility-tracker";

describe("createForegroundVisibilityTracker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("visibilitychange로 foreground 복귀 시 microtask에서 check를 호출한다", async () => {
    const onForegroundCheck = vi.fn();
    const tracker = createForegroundVisibilityTracker(0, onForegroundCheck);

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(onForegroundCheck).not.toHaveBeenCalled();

    await Promise.resolve();

    expect(onForegroundCheck).toHaveBeenCalledTimes(1);
    expect(onForegroundCheck).toHaveBeenCalledWith("visibilitychange");

    tracker.dispose();
  });

  it("debounceMs가 있으면 지정 시간 후 check를 호출한다", () => {
    const onForegroundCheck = vi.fn();
    const tracker = createForegroundVisibilityTracker(150, onForegroundCheck);

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(onForegroundCheck).not.toHaveBeenCalled();

    vi.advanceTimersByTime(150);

    expect(onForegroundCheck).toHaveBeenCalledTimes(1);

    tracker.dispose();
  });

  it("window focus/blur만으로는 check를 호출하지 않는다", async () => {
    const onForegroundCheck = vi.fn();
    const tracker = createForegroundVisibilityTracker(0, onForegroundCheck);

    window.dispatchEvent(new Event("blur"));
    window.dispatchEvent(new Event("focus"));

    await Promise.resolve();

    expect(onForegroundCheck).not.toHaveBeenCalled();

    tracker.dispose();
  });

  it("visibilitychange와 pageshow가 연달아 발생해도 한 번만 호출한다", async () => {
    const onForegroundCheck = vi.fn();
    const tracker = createForegroundVisibilityTracker(0, onForegroundCheck);

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));

    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));

    await Promise.resolve();

    expect(onForegroundCheck).toHaveBeenCalledTimes(1);
    expect(onForegroundCheck).toHaveBeenCalledWith("pageshow");

    tracker.dispose();
  });

  it("복구가 끝난 뒤 pageshow가 와도 다음 pagehide 전까지 반복하지 않는다", async () => {
    const check = vi.fn();
    const tracker = createForegroundVisibilityTracker(0, check);

    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    vi.advanceTimersByTime(500);
    window.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(2);

    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(2);
    tracker.dispose();
  });

  it("숨겨진 상태의 pageshow는 건너뛰고 빠른 재복귀도 처리한다", async () => {
    const check = vi.fn();
    const tracker = createForegroundVisibilityTracker(0, check);
    const hidden = vi.spyOn(document, "hidden", "get");

    window.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(check).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
    tracker.dispose();
  });

  it("다시 숨기거나 해제하면 이전 복귀 예약을 취소한다", () => {
    const check = vi.fn();
    const tracker = createForegroundVisibilityTracker(150, check);

    window.dispatchEvent(new Event("pageshow"));
    vi.advanceTimersByTime(100);
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("pageshow"));
    vi.advanceTimersByTime(50);
    expect(check).not.toHaveBeenCalled();

    tracker.dispose();
    vi.advanceTimersByTime(100);
    expect(check).not.toHaveBeenCalled();
  });
});
