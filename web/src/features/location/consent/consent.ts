import { create } from "zustand";

import sha256 from "crypto-js/sha256";

export const locationTermsUrl = "/terms/location.html";
const version = "1";

function key(username: string) {
  return `pungdung:location-terms:${version}:${sha256(username).toString()}`;
}

export function saveLocationConsent(username: string, agreed: boolean) {
  if (!username) return false;
  try {
    if (agreed) localStorage.setItem(key(username), new Date().toISOString());
    else localStorage.removeItem(key(username));
    return true;
  } catch {
    return false;
  }
}

function readConsent(username?: string) {
  try {
    return !!username && !!localStorage.getItem(key(username));
  } catch {
    return false;
  }
}

type Prompt = {
  sharing: boolean;
  resolve: (accepted: boolean) => void;
};

export const useLocationConsent = create<{
  username: string | undefined;
  agreed: boolean;
  prompt: Prompt | null;
}>(() => ({ username: undefined, agreed: false, prompt: null }));

export function refreshConsent(username?: string) {
  const state = useLocationConsent.getState();
  const agreed = readConsent(username);
  if (state.username === username && state.agreed === agreed && (username || !state.prompt)) return;
  state.prompt?.resolve(false);
  useLocationConsent.setState({ username, agreed, prompt: null });
}

export function hasLocationConsent() {
  const { username, agreed } = useLocationConsent.getState();
  return agreed && readConsent(username);
}

export async function requestLocationConsent(sharing = false) {
  if (!sharing && hasLocationConsent()) return true;
  if (useLocationConsent.getState().prompt) return false;
  return new Promise<boolean>((resolve) => {
    useLocationConsent.setState({ prompt: { sharing, resolve } });
  });
}
