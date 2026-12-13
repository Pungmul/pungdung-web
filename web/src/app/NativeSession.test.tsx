import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { APP_ACTIVE_EVENT } from "@pungdung/bridge-contract";

import { NativeSession } from "./NativeSession";
import { syncNativeSession } from "@/shared/lib/native-app-info";

vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));
vi.mock("@/shared/lib/native-app-info", () => ({ syncNativeSession: vi.fn(async () => {}) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete window.__pungdungActivation;
});

it("웹 브라우저에서는 앱 전용 회원 조회를 실행하지 않는다", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<NativeSession />);
  expect(request).not.toHaveBeenCalled();
});

it("앱 복귀 검증이 시작되면 이전 조회가 뒤늦게 끝나도 무시한다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  let finish!: (value: Response) => void;
  const first = new Promise<Response>((resolve) => { finish = resolve; });
  const snapshot = { status: "authenticated", username: "현재", verifiedAt: 10 };
  vi.stubGlobal("fetch", vi.fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(Response.json(snapshot)));
  window.__pungdungActivation = 1;
  const screen = render(<NativeSession />);
  window.__pungdungActivation = 2;
  act(() => { window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true })); });
  await waitFor(() => expect(syncNativeSession).toHaveBeenCalledWith(2, snapshot));
  await act(async () => { finish(Response.json({ ...snapshot, username: "이전" })); });
  expect(syncNativeSession).toHaveBeenCalledTimes(1);
  screen.unmount();
});
