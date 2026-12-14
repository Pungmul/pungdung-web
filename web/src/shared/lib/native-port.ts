export type NativePort = { postMessage(data: string): void };

export function getNativePort(): NativePort | undefined {
  if (typeof window === "undefined") return;
  const port = (window as Window & { ReactNativeWebView?: NativePort }).ReactNativeWebView;
  return typeof port?.postMessage === "function" ? port : undefined;
}
