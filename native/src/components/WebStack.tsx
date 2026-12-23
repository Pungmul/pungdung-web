import { useRootNavigationState } from "expo-router";
import { Stack } from "expo-router/js-stack";

import { focusedRouteKey } from "../core/navigation/stack-window";

export function WebStack() {
  const top = focusedRouteKey(useRootNavigationState());
  return (
    <Stack
      detachInactiveScreens
      screenOptions={({ route }) => ({
        headerShown: false,
        detachPreviousScreen: route.key !== top,
      })}
    />
  );
}
