import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useLightningCurrentLocationOnMap } from "./useLightningCurrentLocationOnMap";

import { locationStore } from "@/features/location/store";

vi.mock("@/shared/hooks", async () => {
  const { useEffect } = await import("react");
  return { useKakaoMapsEffect: (callback: () => void) => useEffect(callback, [callback]) };
});

const marker = vi.hoisted(() => ({ setMap: vi.fn(), setPosition: vi.fn() }));
vi.mock("../../lib", () => ({ createGPSMarker: () => ({ marker }) }));

describe("번개 지도 현재 위치 보정", () => {
  beforeEach(() => {
    locationStore.setState(locationStore.getInitialState());
    vi.stubGlobal("kakao", { maps: { LatLng: class {} } });
  });

  afterEach(() => {
    cleanup();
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
});
