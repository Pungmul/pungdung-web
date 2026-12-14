"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";

import { goBackInNative, openNativeUrl, replaceNativeUrl } from "./native-app-info";
import { getRuntimeEnvironment } from "./view/isWebViewUserAgent";

export function useScreenRouter() {
  const router = useRouter();
  return useMemo(() => {
    function navigate(method: "push" | "replace", ...args: Parameters<typeof router.push>) {
      if (getRuntimeEnvironment() !== "webview") return router[method](...args);
      const open = method === "replace" ? replaceNativeUrl : openNativeUrl;
      void open(args[0]).then((result) => {
        if (result === "unavailable") router[method](...args);
      });
    }

    return {
      push: (...args: Parameters<typeof router.push>) => navigate("push", ...args),
      replace: (...args: Parameters<typeof router.replace>) => navigate("replace", ...args),
      back(fallback = () => router.back()) {
        if (getRuntimeEnvironment() !== "webview") return fallback();
        void goBackInNative().then((result) => {
          if (result === "unavailable") fallback();
        });
      },
    };
  }, [router]);
}
