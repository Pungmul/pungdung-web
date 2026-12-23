import type { ToastItem } from "@pungdung/bridge-contract";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createToastStore } from "../../../../native/src/shared/toast/toast-store";

const toast = (id: string, duration = 0): ToastItem => ({ id, message: id, type: "info", duration });

describe("앱 공용 토스트", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("화면이 여러 개여도 최근 다섯 개를 유지하고 밀려난 타이머를 해제한다", () => {
    vi.useFakeTimers();
    const store = createToastStore();
    for (const id of ["가", "나", "다", "라", "마", "바"]) {
      store.update({ action: "show", toast: toast(id, 5000) });
    }
    expect(store.getSnapshot().map(item => item.id)).toEqual(["나", "다", "라", "마", "바"]);
    expect(vi.getTimerCount()).toBe(5);
    store.update({ action: "hide" });
    expect(store.getSnapshot()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("같은 요청을 중복 표시하지 않고 자동 종료와 직접 닫기를 구분한다", () => {
    vi.useFakeTimers();
    const store = createToastStore();
    store.update({ action: "show", toast: toast("성공", 1000) });
    store.update({ action: "show", toast: toast("성공", 3000) });
    store.update({ action: "show", toast: toast("안내") });
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot()).toEqual([toast("안내")]);
    store.update({ action: "hide", id: "안내" });
    expect(store.getSnapshot()).toEqual([]);
  });

  it("빈 메시지와 잘못된 시간은 표시하지 않는다", () => {
    const store = createToastStore();
    store.update({ action: "show", toast: toast("  ") });
    store.update({ action: "show", toast: toast("오류", NaN) });
    expect(store.getSnapshot()).toEqual([]);
  });
});
