"use client";

import { useCallback } from "react";

import type { RefObject } from "react";

import { useKakaoMapsEffect } from "@/shared/hooks";

import type { LightningBottomSheetRefType } from "../../types";

type UseLightningMapBottomSheetSyncProps = {
  bottomSheetRef: RefObject<LightningBottomSheetRefType | null>;
  mapRef: RefObject<kakao.maps.Map | null>;
  isMapReady: boolean;
};

export const useLightningMapBottomSheetSync = ({
  bottomSheetRef,
  mapRef,
  isMapReady,
}: UseLightningMapBottomSheetSyncProps) => {
  const syncBottomSheetLevelToMap = useCallback(() => {
    if (!isMapReady || !mapRef.current || !bottomSheetRef.current) return;

    const map = mapRef.current;

    return bottomSheetRef.current.onLevelChange((oldLevel, newLevel) => {
      map.panBy(0, (newLevel - oldLevel) / 2);
    });
  }, [bottomSheetRef, isMapReady, mapRef]);

  useKakaoMapsEffect(syncBottomSheetLevelToMap);
};
