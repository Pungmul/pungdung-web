import { z } from "zod";
import { create } from "zustand";

import { accountHash } from "@/core/api/account-context";

export const locationTermsUrl = "/terms/location.html";
const version = "1";

export const locationConsentPrefix = "pungdung:location-terms:";

function key(username: string) {
  return `${locationConsentPrefix}${version}:${accountHash(username)}`;
}

const consentHistory = z.array(z.object({
  action: z.enum(["agreed", "withdrawn"]),
  at: z.iso.datetime(),
}));

function history(username: string): z.infer<typeof consentHistory> {
  const raw = localStorage.getItem(key(username));
  if (!raw) return [];
  // 이전 버전은 동의 시각 하나만 저장했다.
  if (z.iso.datetime().safeParse(raw).success) return [{ action: "agreed", at: raw }];
  try {
    return consentHistory.safeParse(JSON.parse(raw)).data ?? [];
  } catch {
    return [];
  }
}

export function saveLocationConsent(username: string, agreed: boolean) {
  if (!username) return false;
  try {
    const records = history(username);
    const action = agreed ? "agreed" : "withdrawn";
    if (records.at(-1)?.action === action) return true;
    records.push({ action, at: new Date().toISOString() });
    localStorage.setItem(key(username), JSON.stringify(records));
    return true;
  } catch {
    if (agreed) return false;
    // 저장 공간이 부족해도 기존 동의가 유효하게 남지 않도록 한다.
    try {
      localStorage.removeItem(key(username));
      return true;
    } catch {
      return false;
    }
  }
}

function pauseKey(username: string) {
  return `${locationConsentPrefix}paused:${accountHash(username)}`;
}

function isPaused(username: string) {
  try {
    return localStorage.getItem(pauseKey(username)) === "1";
  } catch {
    return true;
  }
}

export function saveLocationPaused(username: string, paused: boolean) {
  try {
    if (paused) localStorage.setItem(pauseKey(username), "1");
    else localStorage.removeItem(pauseKey(username));
    return true;
  } catch {
    return false;
  }
}

export function saveLocationSharingConsent(username: string) {
  if (!readConsent(username) || isPaused(username)) return false;
  try {
    // 건별 제공 동의는 이용 동의 상태와 분리하여 재사용하지 않는다.
    localStorage.setItem(`${key(username)}:sharing:${crypto.randomUUID()}`, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

function readConsent(username?: string) {
  try {
    return !!username && history(username).at(-1)?.action === "agreed";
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
  paused: boolean;
  prompt: Prompt | null;
}>(() => ({ username: undefined, agreed: false, paused: false, prompt: null }));

export function refreshConsent(username?: string) {
  const state = useLocationConsent.getState();
  const agreed = readConsent(username);
  const paused = !!username && isPaused(username);
  if (state.username === username && state.agreed === agreed && state.paused === paused && (username || !state.prompt)) return;
  state.prompt?.resolve(false);
  useLocationConsent.setState({ username, agreed, paused, prompt: null });
}

export function hasLocationConsent() {
  const { username, agreed } = useLocationConsent.getState();
  return agreed && readConsent(username);
}

export function canUseLocation() {
  const { username, paused } = useLocationConsent.getState();
  return !!username && !paused && hasLocationConsent() && !isPaused(username);
}

export async function requestLocationConsent(
  mode: "use" | "reconfirm" | "sharing" = "use",
  signal?: AbortSignal
) {
  if (signal?.aborted) return false;
  if (mode === "use" && canUseLocation()) return true;
  if (mode === "sharing" && !canUseLocation()) return false;
  if (useLocationConsent.getState().prompt) return false;
  return new Promise<boolean>((resolve) => {
    const prompt: Prompt = {
      sharing: mode === "sharing",
      resolve(accepted) {
        signal?.removeEventListener("abort", cancel);
        resolve(accepted);
      },
    };
    function cancel() {
      if (useLocationConsent.getState().prompt === prompt) {
        useLocationConsent.setState({ prompt: null });
      }
      prompt.resolve(false);
    }
    signal?.addEventListener("abort", cancel, { once: true });
    useLocationConsent.setState({ prompt });
  });
}
