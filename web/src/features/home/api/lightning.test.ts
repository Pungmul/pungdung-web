import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshConsent, saveLocationConsent } from "@/features/location/consent/consent";
import { locationStore } from "@/features/location/store/locationStore";
import { loadNearLightning } from "./lightning";

const api = vi.hoisted(() => ({ current: vi.fn(), search: vi.fn(), fetch: vi.fn() }));
vi.mock("@/features/club", () => ({ clubListApi: async () => [] }));
vi.mock("@/features/my-page", () => ({ getMyPageInfo: async () => ({}) }));
vi.mock("@/features/lightning", () => ({ fetchLightningData: api.search }));
vi.mock("@/shared/lib/native-app-info", () => ({
  getNativeLocationBridge: async () => ({ getCurrentLocation: api.current }),
}));

describe("홈 주변 번개", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("navigator", { userAgent: "Mobile PungdungApp" });
    vi.stubGlobal("fetch", api.fetch);
    window.__pungdungActivation = 1;
    locationStore.getState().resetLocation();
    api.current.mockResolvedValue({ ok: true, position: { latitude: 37, longitude: 127 } });
    const meetings = [4, 2, 3, 1].map((id) => ({
      id, latitude: 37 + id / 100, longitude: 127, status: "OPEN", participantProfiles: [],
    }));
    api.search.mockResolvedValue({ normalLightningMeetings: meetings, schoolLightningMeetings: [meetings[3]] });
  });

  afterEach(() => {
    delete window.__pungdungActivation;
    vi.unstubAllGlobals();
  });

  it("미동의 시 기기와 위치 서버에 요청하지 않고 대체 위치를 사용한다", async () => {
    refreshConsent("other");
    await loadNearLightning();
    expect(api.current).not.toHaveBeenCalled();
    expect(api.fetch).not.toHaveBeenCalled();
    expect(locationStore.getState().locationSource).toBe("seoul_station");
  });

  it("동의 후에도 좌표를 전송하지 않고 거리순으로 중복 없는 세 건을 표시한다", async () => {
    saveLocationConsent("member", true);
    refreshConsent("member");
    const result = await loadNearLightning();
    expect(result.map((entry) => entry.lightningMeeting.id)).toEqual([1, 2, 3]);
    expect(api.current).toHaveBeenCalledOnce();
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it("공개와 학교 전용 목록의 모집 가능 번개만 합쳐 거리순으로 3개를 고른다", async () => {
    saveLocationConsent("member", true);
    refreshConsent("member");
    const meeting = (id: number, status: string) => ({
      id, status, latitude: 37 + id / 100, longitude: 127, participantProfiles: [],
    });
    api.search.mockResolvedValueOnce({
      normalLightningMeetings: [meeting(0, "CLOSED"), meeting(4, "OPEN"), meeting(2, "OPEN")],
      schoolLightningMeetings: [meeting(1, "READY"), meeting(3, "OPEN")],
    });
    expect((await loadNearLightning()).map(item => item.lightningMeeting.id)).toEqual([1, 2, 3]);
    expect(api.fetch).not.toHaveBeenCalled();
  });
});
