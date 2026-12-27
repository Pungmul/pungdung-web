import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AlertModal } from "@/shared/components/ui/AlertModal";
import { alertStore } from "@/shared/store";

import { LocationAllowCta } from "./LocationAllowCta";
import { LocationConsentHost } from "../consent/LocationConsent";
import { canUseLocation, hasLocationConsent, saveLocationConsent, saveLocationPaused } from "../consent/consent";

let path = "/home";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
const gps = vi.fn();
const permission = Object.assign(new EventTarget(), { state: "denied" });
const query = vi.fn(async () => permission);

function renderCta(userAgent: string, standalone = true) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === "(display-mode: standalone)" && standalone && userAgent === "Android",
  }));
  vi.stubGlobal("navigator", {
    userAgent,
    standalone: standalone && userAgent === "iPhone",
    permissions: { query },
    geolocation: { getCurrentPosition: gps },
  });
  const client = new QueryClient();
  const tree = () => (
    <QueryClientProvider client={client}>
      <LocationConsentHost username="member" />
      <LocationAllowCta />
      <AlertModal />
    </QueryClientProvider>
  );
  const view = render(tree());
  return () => view.rerender(tree());
}

async function useMyLocation() {
  fireEvent.click(await screen.findByRole("button", { name: "내 위치 사용" }));
}

async function acceptTerms() {
  fireEvent.click(await screen.findByRole("checkbox"));
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "확인" })); });
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  path = "/home";
  localStorage.clear();
  saveLocationConsent("member", true);
  permission.state = "denied";
});

afterEach(() => {
  cleanup();
  alertStore.getState().close();
  vi.unstubAllGlobals();
  query.mockReset();
  gps.mockReset();
});

it.each([
  ["iPhone", true, "개인정보 보호 및 보안 → 위치 서비스"],
  ["Android", true, "Chrome에서는 설정 → 사이트 설정 → 위치"],
  ["Android", false, "브라우저의 사이트 설정"],
  ["iPhone", false, "브라우저의 사이트 설정"],
])("%s 설치 여부 %s에 맞는 단일 확인 안내를 표시한다", async (ua, standalone, guide) => {
  renderCta(ua, standalone);
  await useMyLocation();
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent(guide);
  expect(dialog.querySelectorAll("button")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "확인" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("내 위치 사용")).toBeEnabled();
  expect(gps).not.toHaveBeenCalled();
});

it("첫 거절 직후에는 안내하지 않고 다시 누를 때 안내한다", async () => {
  permission.state = "prompt";
  gps.mockImplementationOnce((_, reject) => {
    permission.state = "denied";
    reject({ code: 1 });
  });
  renderCta("iPhone");
  await useMyLocation();
  await acceptTerms();
  expect(gps).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog")).toBeNull();
  await useMyLocation();
  expect(await screen.findByRole("dialog")).toHaveTextContent("위치 서비스");
  expect(gps).toHaveBeenCalledOnce();
});

it("위치 권한이 이미 있어도 첫 동의 직후 GPS 조회가 실패하면 안내와 버튼을 유지한다", async () => {
  localStorage.clear();
  permission.state = "granted";
  gps.mockImplementationOnce((_, reject) => reject({ code: 3 }));
  renderCta("iPhone", false);
  await useMyLocation();
  await acceptTerms();
  expect(await screen.findByRole("alert")).toHaveTextContent("요청 시간");
  expect(screen.getByText("내 위치 사용")).toBeEnabled();
});

it("권한 변경 이벤트가 없어도 다시 누르면 권한을 확인하며 GPS 시간 초과 후 재시도할 수 있다", async () => {
  renderCta("Android");
  await useMyLocation();
  fireEvent.click(await screen.findByRole("button", { name: "확인" }));
  permission.state = "granted";
  gps.mockImplementationOnce((_, reject) => reject({ code: 3 }));
  await useMyLocation();
  await acceptTerms();
  expect(await screen.findByRole("alert")).toHaveTextContent("요청 시간");
  gps.mockImplementationOnce(resolve => resolve({ coords: { latitude: 37, longitude: 127 } }));
  await useMyLocation();
  await acceptTerms();
  expect(gps).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("내 위치 사용")).toBeNull();
});

it("권한 조회 API가 지원되지 않으면 직전 거절을 한 번 안내한 뒤 다시 시도할 수 있다", async () => {
  query.mockRejectedValue(new Error("unsupported"));
  gps.mockImplementationOnce((_, reject) => reject({ code: 1 }));
  renderCta("iPhone");
  await useMyLocation();
  await acceptTerms();
  await useMyLocation();
  expect(await screen.findByRole("dialog")).toHaveTextContent("위치 서비스");
  fireEvent.click(screen.getByRole("button", { name: "확인" }));
  await useMyLocation();
  expect(await screen.findByRole("checkbox")).toBeVisible();
});


it("같은 레이아웃에서 경로가 바뀌면 내 위치 사용 재확인창을 닫고 GPS를 요청하지 않는다", async () => {
  permission.state = "prompt";
  const rerender = renderCta("Android", false);
  await useMyLocation();
  expect(await screen.findByRole("checkbox")).toBeVisible();
  path = "/board/main";
  rerender();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(gps).not.toHaveBeenCalled();
});

it("위치 사용만 중지했으면 약관 재확인 없이 내 위치 사용으로 재개한다", async () => {
  permission.state = "granted";
  saveLocationPaused("member", true);
  gps.mockImplementationOnce(resolve => resolve({ coords: { latitude: 37, longitude: 127 } }));
  renderCta("Android");
  expect(canUseLocation()).toBe(false);
  expect(gps).not.toHaveBeenCalled();
  await act(useMyLocation);
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(canUseLocation()).toBe(true);
  expect(gps).toHaveBeenCalledOnce();
  expect(screen.queryByText("내 위치 사용")).toBeNull();
});

it("중지 후 동의를 철회했으면 약관 확인 전에는 재개하지 않는다", async () => {
  permission.state = "granted";
  saveLocationPaused("member", true);
  saveLocationConsent("member", false);
  renderCta("Android");
  await useMyLocation();
  expect(await screen.findByRole("checkbox")).toBeVisible();
  expect(hasLocationConsent()).toBe(false);
  expect(gps).not.toHaveBeenCalled();
});

it("위치 권한이 차단돼 있으면 중지를 해제하지 않고 기기 설정을 안내한다", async () => {
  saveLocationPaused("member", true);
  renderCta("iPhone");
  await useMyLocation();
  expect(await screen.findByRole("dialog")).toHaveTextContent("위치 서비스");
  expect(hasLocationConsent()).toBe(true);
  expect(canUseLocation()).toBe(false);
  expect(gps).not.toHaveBeenCalled();
});

it("중지 해제를 저장하지 못하면 안내하고 GPS를 요청하지 않는다", async () => {
  permission.state = "granted";
  saveLocationPaused("member", true);
  renderCta("Android");
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => {
    throw new Error("storage unavailable");
  });
  try {
    await useMyLocation();
    expect(await screen.findByRole("alert")).toHaveTextContent("위치 설정을 저장하지 못했어요");
    expect(canUseLocation()).toBe(false);
    expect(gps).not.toHaveBeenCalled();
  } finally {
    remove.mockRestore();
  }
});
