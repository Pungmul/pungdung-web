import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadNearLightning } from "./lightning";

import { locationStore } from "@/features/location/store/locationStore";

const api = vi.hoisted(() => ({
  member: vi.fn(),
  clubs: vi.fn(),
  nearby: vi.fn(),
  current: vi.fn(),
  saved: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@/features/club", () => ({ clubListApi: api.clubs }));
vi.mock("@/features/my-page", () => ({ getMyPageInfo: api.member }));
vi.mock("@/features/lightning", () => ({ fetchNearLightning: api.nearby }));
vi.mock("@/features/location/api/client", () => ({
  fetchUserLocation: api.saved, updateUserLocation: api.save,
}));
vi.mock("@/shared/lib/native-app-info", () => ({
  getNativeLocationBridge: async () => ({ getCurrentLocation: api.current }),
}));

describe("앱 재실행 후 홈의 주변 번개 조회", () => {
  const position = { latitude: 37, longitude: 127 };
  let activation = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
    window.__pungdungActivation = ++activation;
    locationStore.setState(locationStore.getInitialState());
    api.saved.mockResolvedValue(null);
    api.current.mockResolvedValue({ ok: true, position });
    api.save.mockResolvedValue(undefined);
    api.nearby.mockResolvedValue({ lightningMeetingList: [] });
    api.clubs.mockResolvedValue([]);
    api.member.mockResolvedValue({});
  });

  afterEach(() => {
    delete window.__pungdungActivation;
    vi.unstubAllGlobals();
  });

  it("저장 위치가 없으면 학교 정보 없이 기기 좌표를 먼저 저장하고 주변 번개를 조회한다", async () => {
    await loadNearLightning();
    expect(api.current).toHaveBeenCalledExactlyOnceWith(activation);
    expect(api.member).not.toHaveBeenCalled();
    expect(api.clubs).not.toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledExactlyOnceWith(position);
    expect(api.save).toHaveBeenCalledBefore(api.nearby);
  });

  it("위치 권한이 없으면 재요청 없이 학교 정보를 조회하고 대체 위치는 저장하지 않는다", async () => {
    api.current.mockResolvedValue({ ok: false, reason: "denied" });
    await loadNearLightning();
    expect(api.current).toHaveBeenCalledOnce();
    expect(api.member).toHaveBeenCalledOnce();
    expect(api.clubs).toHaveBeenCalledOnce();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.nearby).toHaveBeenCalledOnce();
  });

  it("좌표 두 값이 모두 비어 있으면 최초 저장을 마칠 때까지 주변 조회를 보류한다", async () => {
    api.saved.mockResolvedValue({ latitude: null, longitude: null });
    let finish!: () => void;
    api.save.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    const pending = loadNearLightning();
    await vi.waitFor(() => expect(api.save).toHaveBeenCalledExactlyOnceWith(position));
    expect(api.nearby).not.toHaveBeenCalled();
    finish();
    await pending;
    expect(api.nearby).toHaveBeenCalledOnce();
  });

  it.each(["웹", "PWA"])("%s에서는 저장 위치가 없어도 기존 브라우저 위치 조회를 유지한다", async (kind) => {
    delete window.__pungdungActivation;
    const getCurrentPosition = vi.fn((receive) => receive({ coords: position }));
    vi.stubGlobal("navigator", {
      userAgent: "Safari", standalone: kind === "PWA", geolocation: { getCurrentPosition },
    });
    await loadNearLightning();
    expect(api.current).not.toHaveBeenCalled();
    expect(api.member).toHaveBeenCalledBefore(getCurrentPosition);
    expect(api.clubs).toHaveBeenCalledBefore(getCurrentPosition);
    expect(getCurrentPosition).toHaveBeenCalledOnce();
    expect(api.save).toHaveBeenCalledExactlyOnceWith(position);
  });

  it("기존에 저장한 위치와 GPS가 일치하면 중복 저장하지 않는다", async () => {
    api.saved.mockResolvedValue(position);
    await loadNearLightning();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.nearby).toHaveBeenCalledOnce();
  });
});
