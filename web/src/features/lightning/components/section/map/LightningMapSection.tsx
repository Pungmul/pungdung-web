"use client";

import { useState } from "react";

import type { ReactNode, RefObject } from "react";
import type { SwiperRef } from "swiper/react";

import { MapContainer, Spinner } from "@/shared";
import { GPSOutline } from "@/shared/components/Icons";
import { useView } from "@/shared/lib/view/view-store-provider";

import {
  useLightningCardMapSync,
  useLightningCurrentLocationOnMap,
  useLightningMapBottomSheetSync,
  useLightningMapCamera,
  useLightningMarkers,
  useMapMoveToLightningIndexRef,
  useMapPanToCurrentLocationRef,
} from "../../../hooks/view-model";
import { moveToMyLocation } from "../../../lib/move-to-my-location";
import type { LightningBottomSheetRefType, LightningMeeting } from "../../../types";

type LightningMapSectionProps = {
  bottomSheetRef: RefObject<LightningBottomSheetRefType | null>;
  swiperRef: RefObject<SwiperRef | null>;
  lightningList: LightningMeeting[];
  mapPanToCurrentRef: RefObject<(() => void) | null>;
  mapMoveToLightningIndexRef: RefObject<
    ((index: number, speed?: number) => void) | null
  >;
  children?: ReactNode;
};

export function LightningMapSection({ children, ...props }: LightningMapSectionProps) {
  const view = useView();
  return (
    <section className="flex-grow w-full h-full relative md:-left-[8px]">
      <LightningMap key={view} {...props} />
      {children}
    </section>
  );
}

function LightningMap(props: Omit<LightningMapSectionProps, "children">) {
  const [isMapReady, setIsMapReady] = useState(false);
  const {
    bottomSheetRef,
    lightningList,
    mapMoveToLightningIndexRef,
    mapPanToCurrentRef,
    swiperRef,
  } = props;
  const { mapRef, panToCenter } = useLightningMapCamera({ bottomSheetRef });
  const { currentLocation, isLocationLoaded, panToCurrentLocation } =
    useLightningCurrentLocationOnMap({
      mapRef,
      isMapReady,
      panToCenter,
    });
  // 지도 생성 시점의 중심만 고정하고 이후 좌표 변경은 마커와 카메라에 맡긴다.
  const [initialLocation] = useState(currentLocation);
  const { moveToLightningId, moveToLightningIndex } = useLightningCardMapSync({
    bottomSheetRef,
    swiperRef,
    lightningList,
    panToCenter,
    enabled: isMapReady,
  });

  useLightningMapBottomSheetSync({ bottomSheetRef, mapRef, isMapReady });
  useMapPanToCurrentLocationRef({
    mapPanToCurrentRef,
    panToCurrentLocation: isMapReady && isLocationLoaded ? panToCurrentLocation : null,
  });
  useMapMoveToLightningIndexRef({
    mapMoveToLightningIndexRef,
    moveToLightningIndex,
  });
  useLightningMarkers({
    mapRef,
    lightningList,
    onMarkerClick: moveToLightningId,
  });

  return (
    <MapContainer
      initialLocation={initialLocation}
      mapRef={mapRef}
      className="w-full md:w-[calc(100%+8px)] h-full"
      setIsMapReady={setIsMapReady}
    >
      {!(isLocationLoaded && isMapReady) && (
        <div className="absolute w-full h-full flex items-center justify-center bg-black bg-opacity-40 z-10">
          <Spinner
            size={32}
            baseColor="transparent"
            highlightColor="#FFFFFF"
          />
        </div>
      )}
      {currentLocation && (
        <button
          type="button"
          aria-label="내 위치로 이동"
          className="hidden md:flex absolute w-[48px] h-[48px] items-center justify-center shadow-lg z-10 rounded-full bottom-[16px] bg-background right-[16px]"
          onClick={() => void moveToMyLocation(panToCurrentLocation)}
        >
          <span className="flex size-6 items-center justify-center" aria-hidden>
            <GPSOutline className="size-full text-grey-700" />
          </span>
        </button>
      )}
    </MapContainer>
  );
}
