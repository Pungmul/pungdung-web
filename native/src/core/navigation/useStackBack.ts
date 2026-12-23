import { router } from "expo-router";
import type { StackNavigationProp } from "expo-router/js-stack";
import { useNavigation, useRoute, type ParamListBase } from "expo-router/react-navigation";
import { useLayoutEffect } from "react";
import { Platform } from "react-native";

import { session } from "../session";
import { createStackBack } from "./stack-back";

function goBack() {
  if (!router.canGoBack()) return false;
  router.back();
  return true;
}

const stackBack = createStackBack(session.isActive, goBack, callback => requestAnimationFrame(callback));

export function requestStackBack(activation?: number) {
  return activation === undefined ? goBack() : stackBack.request(activation);
}

export function useStackBack() {
  const navigation = useNavigation<StackNavigationProp<ParamListBase>>();
  const { key } = useRoute();

  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    const unsubscribeStart = navigation.addListener("transitionStart", ({ data }) => {
      if (data.closing) stackBack.start(key);
    });
    const unsubscribeEnd = navigation.addListener("transitionEnd", () => stackBack.finish(key));
    return () => {
      unsubscribeStart();
      unsubscribeEnd();
      stackBack.finish(key);
    };
  }, [key, navigation]);
}
