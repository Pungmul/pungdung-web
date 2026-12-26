"use client";

import { useCallback } from "react";

import { updateLocation } from "@/features/location";

import { usePageSignal } from "@/shared/hooks/usePageSignal";

export function useLightningLocationUpdate() {
  const getPageSignal = usePageSignal();
  return useCallback(async () => {
    const signal = getPageSignal();
    return signal ? updateLocation(signal) : null;
  }, [getPageSignal]);
}
