import { createContext, useCallback, useMemo, useState, useSyncExternalStore } from "react";

import { session } from "../session";
import type { TabRoute } from "./web-target";

const order: TabRoute[] = ["/chat", "/board", "/lightning", "/my-page"];

export function useTabPreload() {
  const generation = useSyncExternalStore(session.subscribe, () => session.getSnapshot().generation);
  const authenticated = useSyncExternalStore(session.subscribe, () => session.getSnapshot().snapshot.auth.status === "authenticated");
  const [progress, setProgress] = useState<{ generation: number; loaded: TabRoute[] }>({ generation, loaded: [] });
  const loaded = progress.generation === generation ? progress.loaded : [];
  const next = authenticated ? order.find(route => !loaded.includes(route)) : undefined;

  const finish = useCallback((route: TabRoute) => {
    if (route === "/" || generation !== session.getSnapshot().generation) return;
    setProgress(previous => {
      const completed = previous.generation === generation ? previous.loaded : [];
      return completed.includes(route) ? previous : { generation, loaded: [...completed, route] };
    });
  }, [generation]);

  return useMemo(() => ({ generation, next, finish }), [generation, next, finish]);
}

export const TabPreloadContext = createContext<ReturnType<typeof useTabPreload>>({
  generation: 0, next: undefined, finish: () => {},
});
