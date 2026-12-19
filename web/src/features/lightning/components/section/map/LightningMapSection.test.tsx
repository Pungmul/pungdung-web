import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { LightningMapSection } from "./LightningMapSection";

import { locationStore } from "@/features/location/store";

const view = vi.hoisted(() => ({ current: "mobile" }));
const marker = vi.hoisted(() => ({ setMap: vi.fn(), setPosition: vi.fn() }));

vi.mock("@/shared", async () => ({
  Spinner: () => null,
  MapContainer: (await import("@/shared/components/MapContainer")).default,
}));
vi.mock("@/shared/lib/view/view-store-provider", () => ({ useView: () => view.current }));
vi.mock("@/shared/components/Icons", () => ({ GPSOutline: () => null }));
vi.mock("@/shared/hooks/useKakaoMaps", async () => {
  const { useEffect } = await import("react");
  return { useKakaoMapsEffect: (callback: () => void) => useEffect(callback, [callback]) };
});
vi.mock("@/shared/hooks", async () => import("@/shared/hooks/useKakaoMaps"));
vi.mock("../../../lib", () => ({ createGPSMarker: () => ({ marker }) }));

afterEach(() => {
  cleanup();
  view.current = "mobile";
  locationStore.setState(locationStore.getInitialState());
  vi.unstubAllGlobals();
});

it("화면 배치가 바뀌면 최신 GPS를 중심으로 지도를 만들고 내 위치 마커를 다시 표시한다", () => {
  class LatLng {
    constructor(public latitude: number, public longitude: number) {}
  }
  const maps: MapInstance[] = [];
  class MapInstance {
    panTo = vi.fn();
    constructor(_container: HTMLElement, public options: { center: LatLng }) {
      maps.push(this);
    }
  }
  vi.stubGlobal("kakao", { maps: { Map: MapInstance, LatLng } });
  const position = { latitude: 37.55, longitude: 127.03 };
  locationStore.getState().setResolvedLocation(position, "gps", null);
  const props = {
    bottomSheetRef: { current: null }, swiperRef: { current: null }, lightningList: [],
    mapPanToCurrentRef: { current: null }, mapMoveToLightningIndexRef: { current: null },
  };
  const page = render(<LightningMapSection {...props} />);
  expect(marker.setMap).toHaveBeenLastCalledWith(maps[0]);

  const next = { ...position, latitude: 37.56 };
  act(() => locationStore.getState().setResolvedLocation(next, "gps", null));
  expect(maps).toHaveLength(1);

  view.current = "desktop";
  page.rerender(<LightningMapSection {...props} />);
  expect(maps).toHaveLength(2);
  expect(maps[1]?.options.center).toEqual(next);
  expect(marker.setMap).toHaveBeenCalledWith(null);
  expect(marker.setMap.mock.lastCall?.[0]).toBe(maps[1]);
});
