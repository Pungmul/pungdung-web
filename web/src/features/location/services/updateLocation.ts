import { accountHash } from "@/core/api/account-context";

import { locationStore } from "../store";

import { updateUserLocation } from "../api/client";
import { hasLocationConsent, requestLocationConsent, useLocationConsent } from "../consent/consent";

export async function updateLocation(signal: AbortSignal): Promise<string | null> {
  const { username } = useLocationConsent.getState();
  if (!username) return null;
  const activation = window.__pungdungActivation;
  const isActive = () =>
    !signal.aborted &&
    activation === window.__pungdungActivation &&
    username === useLocationConsent.getState().username;
  if (activation === 0 || !isActive()) return null;
  if (!(await requestLocationConsent("use", signal)) || !isActive()) return null;
  if (!(await requestLocationConsent("sharing", signal)) || !isActive()) return null;

  try {
    const position = await locationStore.getState().requestGpsPosition();
    if (!isActive() || !hasLocationConsent()) return null;
    const expectedAccount = accountHash(username);
    await updateUserLocation(position, signal, expectedAccount);
    return isActive() && hasLocationConsent() ? expectedAccount : null;
  } catch (error) {
    if (!isActive()) return null;
    throw error;
  }
}
