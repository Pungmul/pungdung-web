"use client";

import { useCallback, useRef, useState } from "react";

import type { RefObject } from "react";

import { MAP_LOCATION_FALLBACK } from "@/features/location";

import { useKakaoMapsEffect } from "@/shared/hooks";

import { createGPSMarker } from "../../lib";
import type { GeoCoordinates } from "../../types";

import { locationStore } from "@/features/location/store";

type UseLightningCurrentLocationOnMapProps = {
  mapRef: RefObject<kakao.maps.Map | null>;
  isMapReady: boolean;
  panToCenter: (location: GeoCoordinates) => void;
};

export const useLightningCurrentLocationOnMap = ({
  mapRef,
  isMapReady,
  panToCenter,
}: UseLightningCurrentLocationOnMapProps) => {
  const currentLocation = locationStore((state) => state.currentLocation);
  const locationSource = locationStore((state) => state.locationSource);

  const [isLocationLoaded, setIsLocationLoaded] = useState(false);
  const GPSmarkerRef = useRef<kakao.maps.Marker | null>(null);
  const markerActivation = useRef<number | undefined>(undefined);

  const panToCurrentLocation = useCallback(() => {
    const location = locationStore.getState().currentLocation ?? MAP_LOCATION_FALLBACK;
    panToCenter(location);
  }, [panToCenter]);

  const syncCurrentLocationMarker = useCallback(() => {
    if (!isMapReady || !mapRef.current) return;

    if (!currentLocation || locationSource !== "gps") {
      GPSmarkerRef.current = null;
      panToCurrentLocation();
    } else {
      const activation = window.__pungdungActivation;
      const shouldCenter = !GPSmarkerRef.current || markerActivation.current !== activation;
      if (!GPSmarkerRef.current) {
        GPSmarkerRef.current = createGPSMarker({ locationPoint: currentLocation }).marker;
      } else {
        GPSmarkerRef.current.setPosition(
          new window.kakao.maps.LatLng(currentLocation.latitude, currentLocation.longitude)
        );
      }
      markerActivation.current = activation;
      if (shouldCenter) panToCurrentLocation();
      GPSmarkerRef.current.setMap(mapRef.current);
    }
    setIsLocationLoaded(true);

    return () => {
      GPSmarkerRef.current?.setMap(null);
    };
  }, [currentLocation, isMapReady, locationSource, mapRef, panToCurrentLocation]);

  useKakaoMapsEffect(syncCurrentLocationMarker);

  return {
    currentLocation,
    isLocationLoaded,
    panToCurrentLocation,
  };
};
