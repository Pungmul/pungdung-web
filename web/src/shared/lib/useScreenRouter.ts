"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";

import { Alert } from "@/shared/store/alertStore";

import { goBackInNative, type NativeNavigationResult, openNativeUrl, replaceNativeUrl } from "./native-app-info";
import { getRuntimeEnvironment } from "./view/isWebViewUserAgent";

type NavigationResult = Exclude<NativeNavigationResult, "unavailable">;
type WebRouter = ReturnType<typeof useRouter>;

async function navigate(
  request: () => Promise<NativeNavigationResult>,
  fallback: () => void,
  notifyFailure: boolean
): Promise<NavigationResult> {
  const result = getRuntimeEnvironment() === "webview" ? await request() : "unavailable";
  if (result === "unavailable") {
    fallback();
    return "done";
  }
  if (result === "failed" && notifyFailure) {
    // 응답만 유실됐을 수도 있어 웹에서 같은 이동을 반복하지 않는다.
    Alert.alert({
      title: "화면 이동을 확인하지 못했어요",
      message: "화면이 그대로라면 다시 시도해 주세요.",
    });
  }
  return result;
}

export function useScreenRouter({ notifyFailure = true } = {}) {
  const router = useRouter();
  return useMemo(() => ({
    push: (...args: Parameters<typeof router.push>) =>
      navigate(() => openNativeUrl(args[0]), () => router.push(...args), notifyFailure),
    replace: (...args: Parameters<typeof router.replace>) =>
      navigate(() => replaceNativeUrl(args[0]), () => router.replace(...args), notifyFailure),
    back: (fallback: (web: WebRouter) => void = (web) => web.back()) =>
      navigate(goBackInNative, () => fallback(router), notifyFailure),
  }), [router, notifyFailure]);
}
