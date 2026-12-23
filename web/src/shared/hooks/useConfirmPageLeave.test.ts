import { LEAVE_GUARD_OFF, LEAVE_GUARD_ON } from "@pungdung/bridge-contract";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useConfirmPageLeave } from "./useConfirmPageLeave";

vi.mock("next-navigation-guard", () => ({ useNavigationGuard: vi.fn() }));
vi.mock("@/shared/store", () => ({ Alert: { confirm: vi.fn() } }));

afterEach(() => vi.unstubAllGlobals());

it("앱에서 작성 중일 때만 화면 종료를 막고 저장 성공 직후에는 허용한다", () => {
  const postMessage = vi.fn();
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp PungdungSocket/1" });
  vi.stubGlobal("ReactNativeWebView", { postMessage });
  const { result, rerender, unmount } = renderHook((enabled: boolean) =>
    useConfirmPageLeave({ enabled, alert: { title: "확인", message: "나갈까요?" } }),
    { initialProps: false });
  expect(postMessage).not.toHaveBeenCalled();
  rerender(true);
  expect(postMessage).toHaveBeenLastCalledWith(LEAVE_GUARD_ON);
  act(() => { result.current.allowLeave(); });
  expect(postMessage).toHaveBeenLastCalledWith(LEAVE_GUARD_OFF);
  unmount();
});
