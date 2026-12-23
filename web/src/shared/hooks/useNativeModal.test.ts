import { CLOSE_MODAL_EVENT, MODAL_CLOSED, MODAL_OPEN } from "@pungdung/bridge-contract";
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useNativeModal } from "./useNativeModal";

afterEach(() => vi.unstubAllGlobals());

it("확인창을 먼저 닫고 다음 뒤로 가기는 아래 이미지 뷰어에 전달한다", () => {
  const postMessage = vi.fn();
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  vi.stubGlobal("ReactNativeWebView", { postMessage });
  const close = vi.fn();
  const cancel = vi.fn();
  const viewer = renderHook(() => useNativeModal(true, close, true));
  const alert = renderHook(() => useNativeModal(true, cancel));
  viewer.rerender();
  window.dispatchEvent(new Event(CLOSE_MODAL_EVENT));
  expect(cancel).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  alert.unmount();
  expect(postMessage).toHaveBeenLastCalledWith(MODAL_OPEN(true));
  window.dispatchEvent(new Event(CLOSE_MODAL_EVENT));
  expect(close).toHaveBeenCalledOnce();
  viewer.unmount();
  expect(postMessage).toHaveBeenLastCalledWith(MODAL_CLOSED);
});

it("외부 RN 브라우저에서는 모달 상태 전송과 닫기 이벤트 처리를 건너뛴다", () => {
  const postMessage = vi.fn();
  vi.stubGlobal("ReactNativeWebView", { postMessage });
  const close = vi.fn();
  const viewer = renderHook(() => useNativeModal(true, close));
  window.dispatchEvent(new Event(CLOSE_MODAL_EVENT));
  expect(close).not.toHaveBeenCalled();
  viewer.unmount();
  expect(postMessage).not.toHaveBeenCalled();
});
