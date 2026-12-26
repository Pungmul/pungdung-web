import { create } from "zustand";

import { hasGrantedGeolocationPermission } from "../lib";

import { hasLocationConsent } from "../consent/consent";
import { readPosition, watchLocation } from "../lib/location-provider";
import type { LocationSource, LocationType } from "../types";

let gpsRequest: { requestPermission: boolean; activation: number | undefined; promise: Promise<LocationType> } | null = null;
let gpsActivation: number | undefined;
let gpsResolvedAt = 0;

export function hasRecentGpsPosition() {
  return locationStore.getState().locationSource === "gps" &&
    gpsActivation === window.__pungdungActivation && Date.now() - gpsResolvedAt < 5000;
}

export type LocationView = {
  currentLocation: LocationType | null;
  locationSource: LocationSource | null;
  locationLabel: string | null;
};

let stopWatch: (() => void) | undefined;
type LocationError = Pick<GeolocationPositionError, "code" | "message">;

interface LocationState {
  currentLocation: LocationType | null;
  locationSource: LocationSource | null;
  locationLabel: string | null;
  isWatching: boolean;
  error: LocationError | null;

  setResolvedLocation: (
    location: LocationType,
    source: LocationSource,
    label: string | null
  ) => void;
  getLocationView: () => LocationView;
  setLocationView: (view: LocationView) => void;
  setError: (error: LocationError | null) => void;
  resetLocation: () => void;
  startWatching: () => void;
  stopWatching: () => void;
  requestGpsPosition: (requestPermission?: boolean) => Promise<LocationType>;
  getCurrentPosition: () => Promise<LocationType | null>;
}

export const locationStore = create<LocationState>((set, get) => ({
  currentLocation: null,
  locationSource: null,
  locationLabel: null,
  isWatching: false,
  error: null,

  setResolvedLocation: (location, source, label) => {
    set({
      currentLocation: location,
      locationSource: source,
      locationLabel: label,
      error: null,
    });
  },

  getLocationView: () => {
    const { currentLocation, locationSource, locationLabel } = get();
    return { currentLocation, locationSource, locationLabel };
  },

  setLocationView: (view) => {
    set({
      currentLocation: view.currentLocation,
      locationSource: view.locationSource,
      locationLabel: view.locationLabel,
      error: null,
    });
  },

  setError: (error) => {
    set({ error });
  },

  resetLocation: () => {
    gpsRequest = null;
    gpsResolvedAt = 0;
    get().stopWatching();
    get().setLocationView({ currentLocation: null, locationSource: null, locationLabel: null });
  },

  requestGpsPosition: (requestPermission = true) => {
    if (!hasLocationConsent()) return Promise.reject(new Error("위치기반서비스 동의가 필요해요."));
    const activation = window.__pungdungActivation;
    if (gpsRequest && gpsRequest.activation === activation && (!requestPermission || gpsRequest.requestPermission)) {
      return gpsRequest.promise;
    }

    const promise = readPosition(requestPermission)
      .then((newLocation) => {
        if (!hasLocationConsent() || gpsRequest?.promise !== promise) throw new Error("위치 요청이 만료됐어요.");
        gpsActivation = window.__pungdungActivation;
        gpsResolvedAt = Date.now();
        get().setResolvedLocation(newLocation, "gps", null);
        return newLocation;
      })
      .catch((error: unknown) => {
        if (gpsRequest?.promise === promise && error && typeof error === "object" && "code" in error) {
          get().setError(error as LocationError);
        }
        throw error;
      })
      .finally(() => {
        if (gpsRequest?.promise === promise) gpsRequest = null;
      });

    gpsRequest = { requestPermission, activation, promise };
    return promise;
  },

  getCurrentPosition: async () => {
    if (!hasLocationConsent()) return null;
    const { currentLocation, locationSource } = get();
    if (currentLocation && locationSource === "gps") {
      return currentLocation;
    }

    if (!(await hasGrantedGeolocationPermission())) {
      return null;
    }

    return get().requestGpsPosition(false);
  },

  startWatching: () => {
    if (!hasLocationConsent()) return;
    stopWatch ??= watchLocation(
      (value) => get().setResolvedLocation(value, "gps", null),
      (error) => get().setError(error),
      (isWatching) => set(isWatching ? { isWatching, error: null } : { isWatching })
    );
  },

  stopWatching: () => {
    stopWatch?.();
    stopWatch = undefined;
  },
}));
