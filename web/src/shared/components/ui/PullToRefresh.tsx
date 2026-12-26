"use client";

import { type RefObject, useCallback, useState } from "react";

import { Spinner } from "./Spinner";
import { usePullToRefresh } from "../../hooks/usePullToRefresh";

export function PullToRefresh({
  onRefresh, disabled, failed, label, scrollRoot,
}: {
  onRefresh: () => Promise<unknown>;
  disabled: boolean;
  failed: boolean;
  label: string;
  scrollRoot?: RefObject<HTMLElement | null>;
}) {
  const [isRefreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);
  const busy = disabled || isRefreshing;
  const pull = usePullToRefresh(refresh, busy, scrollRoot);

  return (
    <>
      <div
        className={`flex items-center justify-center overflow-hidden md:hidden ${isRefreshing || pull.distance === 0 ? "transition-[height] duration-200" : ""}`}
        style={{ height: isRefreshing ? 48 : pull.distance }}
        aria-hidden="true"
      >
        <div style={{ opacity: isRefreshing ? 1 : Math.min(pull.distance / 30, 1) }}>
          <Spinner size={30} baseColor="#F3F4F6" highlightColor="#9CA3AF" {...(!isRefreshing ? { progress: pull.progress } : {})} />
        </div>
      </div>
      <div aria-live="polite" className="text-center text-xs text-grey-500 md:hidden">
        <span className="sr-only">{isRefreshing ? "새로고침 중" : pull.ready ? "놓으면 새로고침" : ""}</span>
        {failed ? "새로고침하지 못했어요. 다시 시도해 주세요." : null}
      </div>
      <button type="button" onClick={() => void refresh()} disabled={busy} className="sr-only focus:not-sr-only">
        {label}
      </button>
    </>
  );
}
