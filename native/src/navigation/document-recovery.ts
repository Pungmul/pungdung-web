import { resolveWebTarget } from "./web-target";

export function createDocumentRecovery(initial: string) {
  let last = initial;
  let lastCrash: number | undefined;
  return {
    observe(url: string) {
      const target = resolveWebTarget(url);
      if (target) last = target;
    },
    current: () => last,
    canRestore(now: number) {
      const allow = lastCrash === undefined || now - lastCrash >= 30000;
      lastCrash = now;
      return allow;
    },
  };
}
