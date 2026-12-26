import { hasGrantedGeolocationPermission } from "../lib";

import { resolveFallbackLocation } from "./resolve-fallback-location";
import { hasLocationConsent } from "../consent/consent";
import { locationBridge } from "../lib/location-provider";
import { hasRecentGpsPosition, locationStore } from "../store/locationStore";

export async function resolveGpsPosition() {
  if (!hasLocationConsent() || window.__pungdungActivation === 0) return false;
  if (hasRecentGpsPosition()) return true;
  const activation = window.__pungdungActivation;
  const initial = locationStore.getState().currentLocation;
  try {
    if (!(await locationBridge()) && !(await hasGrantedGeolocationPermission())) {
      if (locationStore.getState().locationSource === "gps") locationStore.getState().resetLocation();
      return false;
    }
    if (activation !== window.__pungdungActivation) return false;
    await locationStore.getState().requestGpsPosition(false);
    return true;
  } catch {
    const state = locationStore.getState();
    if (activation === window.__pungdungActivation && state.locationSource === "gps" && initial === state.currentLocation) {
      state.setLocationView({ currentLocation: null, locationSource: null, locationLabel: null });
    }
    return false;
  }
}

export async function hydrateResolvedLocation(schoolKeyword: string | null, tryGps = true) {
  const activation = window.__pungdungActivation;
  if (activation === 0 || (tryGps && await resolveGpsPosition())) return;
  if (activation !== window.__pungdungActivation) return;
  const resolved = await resolveFallbackLocation(schoolKeyword);
  if (activation !== window.__pungdungActivation) return;
  const state = locationStore.getState();
  if (state.locationSource !== "gps") {
    state.setResolvedLocation(resolved.location, resolved.source, resolved.label);
  }
}
