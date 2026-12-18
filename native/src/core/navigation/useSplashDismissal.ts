import { useEffect } from "react";

const STARTUP_TIMEOUT_MS = 8000;

export function useSplashDismissal(ready: boolean, pathname: string, dismiss: () => void) {
  useEffect(() => {
    if (ready || pathname !== "/") {
      dismiss();
      return;
    }
    const timeout = setTimeout(dismiss, STARTUP_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [dismiss, pathname, ready]);
}
