import { locationStore } from "../store";

import { updateUserLocation } from "../api/client";
import { hasLocationConsent, requestLocationConsent } from "../consent/consent";

export async function updateLocation(signal: AbortSignal) {
  const activation = window.__pungdungActivation;
  const isActive = () => !signal.aborted && activation === window.__pungdungActivation;
  if (activation === 0 || !isActive()) return false;
  if (!(await requestLocationConsent("use", signal)) || !isActive()) return false;
  if (!(await requestLocationConsent("sharing", signal)) || !isActive()) return false;

  try {
    const position = await locationStore.getState().requestGpsPosition();
    if (!isActive() || !hasLocationConsent()) return false;
    await updateUserLocation(position, signal);
    return isActive() && hasLocationConsent();
  } catch (error) {
    if (!isActive()) return false;
    throw error;
  }
}
