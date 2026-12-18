import { isChatRoomTarget, normalizeIncomingLink, tabRouteForTarget } from "../core/navigation/web-target";

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const target = normalizeIncomingLink(path);
  if (!target || target === "/") return "/";
  const tab = tabRouteForTarget(target);
  if (tab) return `${tab}?target=${encodeURIComponent(target)}`;
  if (isChatRoomTarget(target)) return `/chat/room?target=${encodeURIComponent(target)}`;
  return `/screen?target=${encodeURIComponent(target)}`;
}
