type StackState = {
  index?: number;
  routes: readonly { key?: string; state?: StackState }[];
};

export function focusedRouteKey(state: StackState): string | undefined {
  const route = state.routes[state.index ?? 0];
  return route?.state ? focusedRouteKey(route.state) : route?.key;
}

export function detailPath(route?: string) {
  return route === "list" || route === "room" || route === "detail" ? "./detail" : "/screen";
}
