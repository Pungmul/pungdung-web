"use client";

import { useEffect, useRef, useState } from "react";

export function useChatInputFocusDelay(isSyncing: boolean) {
  const [blocked, setBlocked] = useState(isSyncing);
  const syncingRef = useRef(isSyncing);
  syncingRef.current = isSyncing;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (syncingRef.current) {
      timerRef.current = setTimeout(() => setBlocked(false), 2_000);
    }
    const onForeground = () => {
      if (document.hidden || !syncingRef.current) return;
      setBlocked(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setBlocked(false), 1_000);
    };
    document.addEventListener("visibilitychange", onForeground);
    return () => {
      document.removeEventListener("visibilitychange", onForeground);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isSyncing) setBlocked(false);
  }, [isSyncing]);

  return blocked && isSyncing;
}
