import { isFiniteLatLng } from "../lib";

import { resolveFallbackLocation } from "./resolve-fallback-location";
import { hasRecentGpsPosition, locationStore } from "../store/locationStore";
import type { LocationType } from "../types";

function hasResolvedLocation() {
  const { currentLocation, locationSource } = locationStore.getState();
  return locationSource != null || currentLocation != null;
}

async function applyFallbackIfUnresolved(schoolKeyword: string | null) {
  if (hasResolvedLocation()) {
    return;
  }

  const resolved = await resolveFallbackLocation(schoolKeyword);
  if (hasResolvedLocation()) {
    return;
  }

  locationStore
    .getState()
    .setResolvedLocation(resolved.location, resolved.source, resolved.label);
}

let hydrateInFlight: { activation: number | undefined; promise: Promise<boolean> } | null = null;

function keepResolvedOrServerLocation(serverLocation: LocationType | null) {
  if (hasResolvedLocation()) {
    return;
  }

  if (!isFiniteLatLng(serverLocation)) {
    return;
  }

  locationStore.getState().setLocationView({
    currentLocation: serverLocation,
    locationSource: null,
    locationLabel: null,
  });
}

async function hydrateResolvedLocationOnce(
  schoolKeyword: string | null,
  serverLocation: LocationType | null
) {
  if (hasRecentGpsPosition()) return true;
  const activation = window.__pungdungActivation;
  const initialLocation = locationStore.getState().currentLocation;
  try {
    await locationStore.getState().requestGpsPosition(false);
    return true;
  } catch {
    if (activation !== window.__pungdungActivation) return false;
    // GPS 실패 시 서버 좌표, 없으면 학교/서울역
  }

  if (locationStore.getState().locationSource === "gps" && locationStore.getState().currentLocation === initialLocation) {
    locationStore.getState().setLocationView({ currentLocation: null, locationSource: null, locationLabel: null });
  }
  keepResolvedOrServerLocation(serverLocation);
  await applyFallbackIfUnresolved(schoolKeyword);
  return false;
}

export async function hydrateResolvedLocation(
  schoolKeyword: string | null,
  serverLocation: LocationType | null = null
) {
  const activation = window.__pungdungActivation;
  if (hydrateInFlight && hydrateInFlight.activation === activation) return hydrateInFlight.promise;

  const promise = hydrateResolvedLocationOnce(schoolKeyword, serverLocation).finally(() => {
    if (hydrateInFlight?.promise === promise) hydrateInFlight = null;
  });
  hydrateInFlight = { activation, promise };
  return promise;
}
