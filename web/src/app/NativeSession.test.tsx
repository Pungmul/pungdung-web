import { APP_ACTIVE_EVENT, type AppSnapshot, UNKNOWN_SESSION } from "@pungdung/bridge-contract";
import { QueryObserver } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { getQueryClient } from "@/core/config/queryClient";

import { syncNativeSession } from "@/shared/lib/native-app-info";

import { NativeSession } from "./NativeSession";
import { createSessionStore } from "../../../native/src/core/session";

import { myPageQueries } from "@/features/my-page/queries";

vi.mock("next/navigation", () => ({ usePathname: () => "/my-page" }));
vi.mock("@/shared/lib/native-app-info", () => ({ syncNativeSession: vi.fn(async () => {}) }));

afterEach(() => {
  getQueryClient().clear();
  vi.mocked(syncNativeSession).mockReset();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete window.__pungdungActivation;
});

it.each([
  {
    reason: "로그아웃",
    snapshot: { auth: { status: "unauthenticated", username: null, verifiedAt: 20 }, profile: null },
    generation: 1,
  },
  { reason: "조회 실패", snapshot: UNKNOWN_SESSION, generation: 0 },
] as const)("$reason 후 다른 계정으로 로그인하면 브리지에서 지연된 이전 사진과 세션을 무시한다", async ({ snapshot, generation }) => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  const store = createSessionStore();
  const previous: AppSnapshot = {
    auth: { status: "authenticated", username: "이전", verifiedAt: 10 },
    profile: { profileImageUrl: "/profiles/previous.jpg" },
  };
  const current: AppSnapshot = {
    auth: { status: "authenticated", username: "현재", verifiedAt: 30 },
    profile: { profileImageUrl: "/profiles/current.jpg" },
  };
  const first = store.activate();
  store.sync(first, previous);
  window.__pungdungActivation = first;
  let deliverPrevious!: () => void;
  vi.mocked(syncNativeSession).mockImplementation(async (activation, value) => {
    if (activation === first) {
      deliverPrevious = () => store.sync(activation, value);
      return;
    }
    store.sync(activation, value);
  });
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(previous))
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(Response.json(current)));
  const screen = render(<NativeSession />);
  await waitFor(() => expect(syncNativeSession).toHaveBeenCalledWith(first, previous));

  function activate() {
    window.__pungdungActivation = store.activate();
    window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true }));
  }
  act(activate);
  await waitFor(() => expect(store.getSnapshot()).toMatchObject({ snapshot, generation }));
  act(activate);
  await waitFor(() => expect(store.getSnapshot()).toMatchObject({ snapshot: current, generation: 1 }));
  deliverPrevious();
  expect(store.getSnapshot()).toMatchObject({ snapshot: current, generation: 1 });
  screen.unmount();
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
  const snapshot = {
    auth: { status: "authenticated", username: "현재", verifiedAt: 10 },
    profile: { profileImageUrl: "/profiles/me.jpg" },
  };
  vi.stubGlobal("fetch", vi.fn()
    .mockReturnValueOnce(first)
    .mockResolvedValueOnce(Response.json(snapshot)));
  window.__pungdungActivation = 1;
  const screen = render(<NativeSession />);
  window.__pungdungActivation = 2;
  act(() => { window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true })); });
  await waitFor(() => expect(syncNativeSession).toHaveBeenCalledWith(2, snapshot));
  await act(async () => { finish(Response.json({ ...snapshot, auth: { ...snapshot.auth, username: "이전" } })); });
  expect(syncNativeSession).toHaveBeenCalledTimes(1);
  screen.unmount();
});

it("같은 사진으로 패명만 바꿔도 복귀한 마이페이지의 회원 정보를 다시 읽는다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  const client = getQueryClient();
  const member = {
    username: "현재", name: "테스트", phoneNumber: "", email: "", clubName: "이전",
    profile: {
      id: 1, fullFilePath: "/me.jpg", originalFilename: "", convertedFileName: "",
      fileType: "image/jpeg", fileSize: 0, createdAt: "",
    },
  };
  const options = myPageQueries.info();
  client.setQueryData(options.queryKey, member);
  const queryFn = vi.fn(async () => ({ ...member, clubName: "변경" }));
  const observer = new QueryObserver(client, { ...options, queryFn });
  const unsubscribe = observer.subscribe(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    auth: { status: "authenticated", username: member.username, verifiedAt: 20 },
    profile: { profileImageUrl: "/me.jpg" },
  })));
  const screen = render(<NativeSession />);
  window.__pungdungActivation = 2;
  act(() => { window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true })); });
  await waitFor(() => expect(client.getQueryData(options.queryKey)?.clubName).toBe("변경"));
  expect(queryFn).toHaveBeenCalledOnce();
  unsubscribe();
  screen.unmount();
});

it("프로필 수정 후 복귀하면 세션 조회 한 번으로 이전 화면의 사진과 앱 사본을 갱신한다", async () => {
  vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
  const client = getQueryClient();
  const { queryKey } = myPageQueries.info();
  const member = {
    username: "현재", name: "테스트", phoneNumber: "", email: "",
    profile: {
      id: 1, fullFilePath: "/before.jpg", originalFilename: "", convertedFileName: "",
      fileType: "image/jpeg", fileSize: 0, createdAt: "",
    },
  };
  client.setQueryData(queryKey, member, { updatedAt: 100 });
  const snapshot = {
    auth: { status: "authenticated", username: member.username, verifiedAt: 20 },
    profile: { profileImageUrl: "/after.jpg" },
  };
  const request = vi.fn().mockResolvedValueOnce(Response.json(snapshot));
  vi.stubGlobal("fetch", request);
  const screen = render(<NativeSession />);
  window.__pungdungActivation = 3;
  act(() => { window.dispatchEvent(new CustomEvent(APP_ACTIVE_EVENT, { detail: true })); });
  await waitFor(() => expect(syncNativeSession).toHaveBeenCalledWith(3, snapshot));
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith("/api/auth/session", expect.anything());
  expect(client.getQueryData(queryKey)?.profile.fullFilePath).toBe("/after.jpg");
  expect(client.getQueryState(queryKey)?.dataUpdatedAt).toBe(100);
  screen.unmount();
});
