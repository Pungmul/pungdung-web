import { locationStore } from "../store";

import { updateUserLocation } from "../api/client";
import { hasLocationConsent, requestLocationConsent } from "../consent/consent";

export async function updateLocation() {
  if (!(await requestLocationConsent())) return false;
  if (!(await requestLocationConsent("sharing"))) return false;
  const activation = window.__pungdungActivation;
  if (activation === 0) return false;
  const position = await locationStore.getState().requestGpsPosition();
  if (!hasLocationConsent() || activation !== window.__pungdungActivation) return false;
  await updateUserLocation(position);
  return true;
}
