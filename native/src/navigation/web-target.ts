declare const __DEV__: boolean;

const defaultWebUrl = typeof __DEV__ !== "undefined" && __DEV__
  ? "http://localhost:3000"
  : "https://app.pungdung.kr";

export const WEB_BASE_URL = process.env.EXPO_PUBLIC_WEB_URL || defaultWebUrl;

const tabPaths = {
  "/home": "/",
  "/lightning": "/lightning",
  "/board/main": "/board",
  "/chats/r/inbox": "/chat",
  "/my-page": "/my-page",
} as const;

export type TabRoute = (typeof tabPaths)[keyof typeof tabPaths];

function targetPathname(target: string) {
  return new URL(target, WEB_BASE_URL).pathname.replace(/\/+$/, "") || "/";
}

export function resolveWebTarget(href: string) {
  try {
    const url = new URL(href, WEB_BASE_URL);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.origin !== new URL(WEB_BASE_URL).origin) {
      return null;
    }
    if (url.pathname.startsWith("//")) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function tabRouteForTarget(target: string): TabRoute | null {
  const pathname = targetPathname(target);
  return tabPaths[pathname as keyof typeof tabPaths] ?? null;
}

export function isBoardListTarget(target: string) {
  return /^\/board\/(?:\d+|hot-post|my-post|my-comment|promote\/l|promote\/upcoming)$/.test(targetPathname(target));
}

export function shouldPushBoardList(source: string | null, target: string) {
  return source !== null && tabRouteForTarget(source) === "/board" && isBoardListTarget(target);
}

export function isChatRoomTarget(target: string) {
  const pathname = targetPathname(target);
  return pathname !== "/chats/r/inbox" && /^\/chats\/r\/[^/]+$/.test(pathname);
}

export function normalizeIncomingLink(path: string) {
  try {
    const link = new URL(path, WEB_BASE_URL);
    if (link.origin === "https://app.pungdung.kr" && !link.pathname.startsWith("//")) {
      return resolveWebTarget(`${link.pathname}${link.search}${link.hash}`);
    }
    if (link.protocol === "pungdung:") {
      const pathname = link.host ? `/${link.host}${link.pathname}` : link.pathname;
      if (!pathname.startsWith("/") || pathname.startsWith("//")) return null;
      return resolveWebTarget(`${pathname}${link.search}${link.hash}`);
    }
    return resolveWebTarget(link.toString());
  } catch {
    return null;
  }
}
