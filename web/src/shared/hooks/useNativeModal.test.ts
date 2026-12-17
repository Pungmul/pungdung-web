import { CLOSE_MODAL_EVENT, MODAL_CLOSED,MODAL_OPEN } from "@pungdung/bridge-contract";
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useNativeModal } from "./useNativeModal";

afterEach(() => { Reflect.deleteProperty(window, "ReactNativeWebView"); });

it("확인창을 먼저 닫고 다음 뒤로 가기는 아래 이미지 뷰어에 전달한다", () => {
  const postMessage = vi.fn();
  window.ReactNativeWebView = { postMessage };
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

it("브라우저에서는 앱 닫기 이벤트를 처리하지 않는다", () => {
  const close = vi.fn();
  const viewer = renderHook(() => useNativeModal(true, close));
  window.dispatchEvent(new Event(CLOSE_MODAL_EVENT));
  expect(close).not.toHaveBeenCalled();
  viewer.unmount();
});
