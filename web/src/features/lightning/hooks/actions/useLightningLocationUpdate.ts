"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { updateLocation } from "@/features/location";

export function useLightningLocationUpdate() {
  const pathname = usePathname();
  const controller = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    function activate() {
      controller.current ??= new AbortController();
    }
    function cancel() {
      controller.current?.abort();
      controller.current = null;
    }

    activate();
    window.addEventListener("pagehide", cancel);
    window.addEventListener("pageshow", activate);
    return () => {
      window.removeEventListener("pagehide", cancel);
      window.removeEventListener("pageshow", activate);
      cancel();
    };
  }, [pathname]);

  return useCallback(async () => {
    const signal = controller.current?.signal;
    return signal ? updateLocation(signal) : false;
  }, []);
}
