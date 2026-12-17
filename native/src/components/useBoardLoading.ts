import { useEffect, useState } from "react";

import { isBoardListTarget, isPostDetailTarget } from "../navigation/web-target";

export const BOARD_PAINTED = JSON.stringify({ type: "pungdung:board-painted" });
const BOARD_PAINT_SCRIPT = `
  requestAnimationFrame(() => requestAnimationFrame(() => {
    window.ReactNativeWebView.postMessage(${JSON.stringify(BOARD_PAINTED)});
  }));
  true;`;
const PAINT_SIGNAL_TIMEOUT_MS = 1000;

export function useBoardLoading(target: string) {
  const kind = isPostDetailTarget(target) ? "post" : isBoardListTarget(target) ? "list" : null;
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
      inject(BOARD_PAINT_SCRIPT);
    },
    onPaint() {
      setPhase(current => current === "waitingForPaint" ? "fading" : current);
    },
    onError() {
      setPhase(null);
    },
  } as const;
}
