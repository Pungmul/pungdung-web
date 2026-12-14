import { create } from "zustand";

import { hasGrantedGeolocationPermission } from "../lib";

import { readPosition, watchLocation } from "../lib/location-provider";
import type { LocationSource, LocationType } from "../types";

let gpsRequest: Promise<LocationType> | null = null;
let gpsResolvedAt = 0;

export function hasRecentGpsPosition() {
  return locationStore.getState().locationSource === "gps" && Date.now() - gpsResolvedAt < 5000;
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

  requestGpsPosition: (requestPermission = true) => {
    if (!gpsRequest) {
      gpsRequest = readPosition(requestPermission)
        .then((newLocation) => {
          gpsResolvedAt = Date.now();
          get().setResolvedLocation(newLocation, "gps", null);
          return newLocation;
        })
        .catch((error: unknown) => {
          if (error && typeof error === "object" && "code" in error) {
            get().setError(error as LocationError);
          }
          throw error;
        })
        .finally(() => {
          gpsRequest = null;
        });
    }

    return gpsRequest;
  },

  getCurrentPosition: async () => {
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
