import { createContext, useCallback, useMemo, useState, useSyncExternalStore } from "react";

import { session } from "../session";
import { tabRouteForTarget, type TabRoute } from "./web-target";

const order: TabRoute[] = ["/chat", "/board", "/lightning", "/my-page"];
type TabResults = Partial<Record<TabRoute, "loaded" | "fallback">>;

export function useTabPreload() {
  const generation = useSyncExternalStore(session.subscribe, () => session.getSnapshot().generation);
  const status = useSyncExternalStore(session.subscribe, () => session.getSnapshot().snapshot.auth.status);
  const [progress, setProgress] = useState<{ generation: number; results: TabResults }>({ generation, results: {} });
  const results = progress.generation === generation ? progress.results : {};
  const next = status === "authenticated" ? order.find(route => !results[route]) : undefined;
  const home = results["/"];
  const ready = home === "fallback" || (home === "loaded" && status !== "unknown" && !next);

  const finish = useCallback((route: TabRoute, path: string | null) => {
    if (generation !== session.getSnapshot().generation) return;
    const result = path && tabRouteForTarget(path) === route ? "loaded" : "fallback";
    setProgress(previous => {
      const completed = previous.generation === generation ? previous.results : {};
      if (completed[route]) return previous;
      return { generation, results: { ...completed, [route]: result } };
    });
  }, [generation]);

  return useMemo(() => ({ generation, next, finish, ready }), [generation, next, finish, ready]);
}

export const TabPreloadContext = createContext<ReturnType<typeof useTabPreload>>({
  generation: 0, next: undefined, finish: () => {}, ready: false,
});
