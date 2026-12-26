import { refreshConsent, saveLocationConsent } from "@/features/location/consent/consent";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { alertStore } from "@/shared/store/alertStore";

import { useLightningCurrentLocationOnMap } from "./useLightningCurrentLocationOnMap";
import { moveToMyLocation } from "../../lib/move-to-my-location";

import { locationStore } from "@/features/location/store";

vi.mock("@/shared/hooks", async () => {
  const { useEffect } = await import("react");
  return { useKakaoMapsEffect: (callback: () => void) => useEffect(callback, [callback]) };
});

const marker = vi.hoisted(() => ({ setMap: vi.fn(), setPosition: vi.fn() }));
vi.mock("../../lib", () => ({ createGPSMarker: () => ({ marker }) }));

describe("번개 지도 현재 위치 보정", () => {
  beforeEach(() => {
    saveLocationConsent("member", true);
    refreshConsent("member");
    locationStore.setState(locationStore.getInitialState());
    vi.stubGlobal("kakao", { maps: { LatLng: class {} } });
  });

  afterEach(() => {
    cleanup();
    delete window.__pungdungActivation;
    alertStore.getState().close();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("기본 위치 이후 GPS가 늦게 도착해도 내 위치 버튼과 같은 보정을 적용한다", () => {
    const panToCenter = vi.fn();
    const mapRef = { current: {} as kakao.maps.Map };
    const { result } = renderHook(() =>
      useLightningCurrentLocationOnMap({ mapRef, isMapReady: true, panToCenter })
    );
    const gps = { latitude: 37.5572, longitude: 126.925 };
    act(() => locationStore.getState().setResolvedLocation(gps, "gps", null));
    expect(marker.setMap).toHaveBeenLastCalledWith(mapRef.current);
    expect(panToCenter).toHaveBeenLastCalledWith(gps);

    panToCenter.mockClear();
    const next = { ...gps, latitude: 37.558 };
    act(() => locationStore.getState().setResolvedLocation(next, "gps", null));
    expect(marker.setPosition).toHaveBeenCalledOnce();
    expect(panToCenter).not.toHaveBeenCalled();
    result.current.panToCurrentLocation();
    expect(panToCenter).toHaveBeenCalledExactlyOnceWith(next);
  });

  it("번개 탭에 돌아온 뒤 첫 GPS만 다시 가운데 맞추고 이후 좌표는 마커만 갱신한다", () => {
    window.__pungdungActivation = 1;
    const panToCenter = vi.fn();
    const mapRef = { current: {} as kakao.maps.Map };
    const gps = { latitude: 37.55, longitude: 126.97 };
    locationStore.getState().setResolvedLocation(gps, "gps", null);
    renderHook(() => useLightningCurrentLocationOnMap({ mapRef, isMapReady: true, panToCenter }));
    panToCenter.mockClear();

    window.__pungdungActivation = 2;
    const next = { ...gps, latitude: 37.57 };
    act(() => locationStore.getState().setResolvedLocation(next, "gps", null));
    act(() => locationStore.getState().setResolvedLocation(gps, "gps", null));
    expect(panToCenter).toHaveBeenCalledExactlyOnceWith(next);
    expect(marker.setPosition).toHaveBeenCalledTimes(2);
  });

  it("앱에서 GPS 버튼을 누르면 권한을 다시 묻지 않고 방금 받은 위치로 이동한다", async () => {
    window.__pungdungActivation = 7;
    const previous = { latitude: 37.55, longitude: 126.92 };
    const next = { latitude: 37.56, longitude: 126.97 };
    const requestGpsPosition = vi.fn(async () => {
      locationStore.getState().setResolvedLocation(next, "gps", null);
      return next;
    });
    locationStore.setState({ currentLocation: previous, locationSource: "gps", requestGpsPosition });
    const panToCenter = vi.fn();
    const mapRef = { current: {} as kakao.maps.Map };
    const { result } = renderHook(() =>
      useLightningCurrentLocationOnMap({ mapRef, isMapReady: true, panToCenter })
    );
    panToCenter.mockClear();
    await act(() => moveToMyLocation(result.current.panToCurrentLocation));
    expect(requestGpsPosition).toHaveBeenCalledExactlyOnceWith(false);
    expect(panToCenter).toHaveBeenCalledExactlyOnceWith(next);
  });

  it("앱에서 GPS가 응답하지 않으면 대체 좌표로 이동하지 않고 재시도를 안내한다", async () => {
    window.__pungdungActivation = 7;
    const pan = vi.fn();
    locationStore.setState({ requestGpsPosition: vi.fn().mockRejectedValue({ code: 3, reason: "timeout" }) });
    await moveToMyLocation(pan);
    expect(pan).not.toHaveBeenCalled();
    expect(alertStore.getState().data.message).toContain("잠시 후 다시 시도");
  });

  it("일반 웹에서 이미 GPS를 표시할 때는 지도 중심만 이동한다", async () => {
    const pan = vi.fn();
    const requestGpsPosition = vi.fn();
    locationStore.setState({ requestGpsPosition, locationSource: "gps" });
    await moveToMyLocation(pan);
    expect(pan).toHaveBeenCalledOnce();
    expect(requestGpsPosition).not.toHaveBeenCalled();
  });
});
