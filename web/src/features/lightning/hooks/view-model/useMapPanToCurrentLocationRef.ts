"use client";

import { useLayoutEffect } from "react";

import type { RefObject } from "react";

type UseMapPanToCurrentLocationRefProps = {
  mapPanToCurrentRef: RefObject<(() => void) | null>;
  panToCurrentLocation: (() => void) | null;
};

export const useMapPanToCurrentLocationRef = ({
  mapPanToCurrentRef,
  panToCurrentLocation,
}: UseMapPanToCurrentLocationRefProps) => {
  useLayoutEffect(() => {
    mapPanToCurrentRef.current = panToCurrentLocation;

    return () => {
      mapPanToCurrentRef.current = null;
    };
  }, [mapPanToCurrentRef, panToCurrentLocation]);
};
