import { router } from "expo-router";
import { Linking } from "react-native";

import { session } from "../session";
import { detailPath } from "./stack-window";
import { isChatRoomTarget, resolveExternalUrl, resolveWebTarget, shouldPushBoardList, tabRouteForTarget } from "./web-target";

export async function navigateToUrl(href: string, action: "push" | "replace") {
  const target = resolveWebTarget(href);
  if (!target) {
    const external = resolveExternalUrl(href);
    if (!external) throw new Error("허용되지 않은 URL입니다.");
    await Linking.openURL(external);
    return;
  }
  const tabRoute = tabRouteForTarget(target);
  if (tabRoute) {
    if (router.canDismiss()) router.dismissAll();
    router.navigate({ pathname: tabRoute, params: { target } });
    return;
  }
  if (action === "push" && shouldPushBoardList(session.getActivePath(), target)) {
    router.push({ pathname: "/board/list", params: { target } });
    return;
  }
  if (isChatRoomTarget(target)) {
    const route = { pathname: "/chat/room" as const, params: { target } };
    if (action === "replace") router.replace(route);
    else router.push(route, { withAnchor: true });
    return;
  }
  const route = { pathname: detailPath(session.getActiveRoute()), params: { target } };
  if (action === "replace") router.replace(route);
  else router.push(route);
}
