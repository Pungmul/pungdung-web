import { isAppSnapshot, UNKNOWN_SESSION, type AppSnapshot } from "@pungdung/bridge-contract";

import { createBoardChanges } from "./board/board-changes";

export function createSessionStore() {
  let sequence = 0;
  let activation: number | null = null;
  const isActive = (id: number) => id > 0 && id === activation;
  const boardChanges = createBoardChanges(isActive);
  let activeRoute: string | undefined;
  let activePath: string | null = null;
  let lastAccount: string | null = null;
  let state: { snapshot: AppSnapshot; generation: number; hideTabs: boolean } = {
    snapshot: UNKNOWN_SESSION, generation: 0, hideTabs: true,
  };
  const listeners = new Set<() => void>();

  function publish(update: Partial<typeof state>) {
    state = { ...state, ...update };
    listeners.forEach((notify) => notify());
  }

  return {
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    getSnapshot: () => state,
    isActive,
    boardChanges,
    getActivePath: () => activePath,
    getActiveRoute: () => activeRoute,
    activate(route?: string) {
      activeRoute = route;
      activePath = null;
      activation = ++sequence;
      return activation;
    },
    deactivate(id: number) {
      if (id !== activation) return;
      activePath = null;
      activeRoute = undefined;
      activation = null;
    },
    setPath(id: number, path: string) {
      if (id !== activation) return;
      activePath = path;
      const hideTabs = /^\/(login|logout|sign-up|reset-password|kakao)(\/|$)/.test(path);
      if (state.hideTabs !== hideTabs) publish({ hideTabs });
    },
    sync(id: number, snapshot: AppSnapshot) {
      if (activation === null || id !== activation || !isAppSnapshot(snapshot)) return false;
      const { auth, profile } = snapshot;
      const reset = auth.status !== "unknown" && lastAccount !== null &&
        lastAccount !== auth.username;
      if (auth.status !== "unknown") lastAccount = auth.username;
      if (reset) {
        boardChanges.clear();
        activePath = null;
        activeRoute = undefined;
        activation = null;
      }
      const samePhoto = !reset && state.snapshot.profile?.profileImageUrl === profile?.profileImageUrl;
      publish({
        snapshot: { auth, profile: samePhoto ? state.snapshot.profile : profile },
        generation: state.generation + Number(reset),
      });
      return reset;
    },
  };
}

export const session = createSessionStore();
