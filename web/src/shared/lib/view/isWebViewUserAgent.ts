import { APP_USER_AGENT } from "@pungdung/bridge-contract";

export function isWebViewUserAgent(userAgent: string) {
  return userAgent.split(/\s+/).includes(APP_USER_AGENT);
}

export function getRuntimeEnvironment() {
  if (typeof window === "undefined") return "unknown";
  if (isWebViewUserAgent(navigator.userAgent)) return "webview";
  return window.matchMedia?.("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
    ? "pwa"
    : "browser";
}
