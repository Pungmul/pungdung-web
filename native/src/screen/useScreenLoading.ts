import { useEffect, useState } from "react";

import { isBoardListTarget, isPostDetailTarget } from "../core/navigation/web-target";

export const SCREEN_PAINTED = JSON.stringify({ type: "pungdung:board-painted" });
const SCREEN_PAINT_SCRIPT = `
  requestAnimationFrame(() => requestAnimationFrame(() => {
    window.ReactNativeWebView.postMessage(${JSON.stringify(SCREEN_PAINTED)});
  }));
  true;`;
const PAINT_SIGNAL_TIMEOUT_MS = 1000;

export type SkeletonKind = "post" | "board-list";

function skeletonFor(target: string): SkeletonKind | null {
  if (isPostDetailTarget(target)) return "post";
  if (isBoardListTarget(target)) return "board-list";
  return null;
}

export function useScreenLoading(target: string) {
  const kind = skeletonFor(target);
  const [phase, setPhase] = useState<"loading" | "waitingForPaint" | "fading" | null>(
    kind ? "loading" : null,
  );

  useEffect(() => {
    if (phase !== "waitingForPaint") return;
    // 웹의 프레임 응답이 누락되어도 로드된 화면을 계속 가리지 않는다.
    const timeout = setTimeout(() => setPhase("fading"), PAINT_SIGNAL_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [phase]);

  return {
    kind,
    phase,
    onLoad(inject: (script: string) => void) {
      if (phase !== "loading") return;
      setPhase("waitingForPaint");
      inject(SCREEN_PAINT_SCRIPT);
    },
    onPaint() {
      setPhase(current => current === "waitingForPaint" ? "fading" : current);
    },
    onError() {
      setPhase(null);
    },
  } as const;
}
