import { getRuntimeEnvironment } from "./view/isWebViewUserAgent";

export type NativePort = { postMessage(data: string): void };

export function getNativePort(): NativePort | undefined {
  if (getRuntimeEnvironment() !== "webview") return;
  const port = window.ReactNativeWebView;
  return typeof port?.postMessage === "function" ? port : undefined;
}
