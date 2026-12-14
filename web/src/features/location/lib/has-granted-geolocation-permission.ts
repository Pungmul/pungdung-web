import { locationBridge } from "./location-provider";

export async function hasGrantedGeolocationPermission(): Promise<boolean> {
  try {
    const bridge = await locationBridge();
    if (bridge) {
      const state = await bridge.getLocationPermission();
      return state.servicesEnabled && state.status === "granted";
    }
    const status = await navigator.permissions?.query({ name: "geolocation" });
    return status?.state === "granted";
  } catch {
    return false;
  }
}
