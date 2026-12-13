import { useLocalSearchParams } from "expo-router";

import { resolveWebTarget, tabRouteForTarget } from "../navigation/web-target";
import { WebScreen } from "./WebScreen";

export function TabWebScreen({ defaultTarget }: { defaultTarget: string }) {
  const { target } = useLocalSearchParams<{ target?: string }>();
  const resolved = typeof target === "string" ? resolveWebTarget(target) : null;
  const selected = resolved && tabRouteForTarget(resolved) === tabRouteForTarget(defaultTarget)
    ? resolved
    : defaultTarget;
  return <WebScreen target={selected} />;
}
