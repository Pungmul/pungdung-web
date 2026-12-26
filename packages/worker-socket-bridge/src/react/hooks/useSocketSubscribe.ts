"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useSocketConnection, useSocketTopicsReady } from "./useSocketConnection";
import type { SocketListener, SubscriptionStatus } from "../../protocol";
import { useSocketManagerOptional } from "../SocketManagerProvider";

interface UseSocketSubscriptionParams<T = unknown> {
  topic: string | undefined;
  onMessage: (data: T) => void;
  enabled?: boolean;
}

export function useSocketSubscription<T = unknown>({
  topic,
  onMessage,
  enabled = true,
}: UseSocketSubscriptionParams<T>) {
  const socket = useSocketManagerOptional();
  const isConnected = useSocketConnection();

  const active = Boolean(socket && enabled && topic);
  const { statuses } = useSocketTopicsReady(active && topic ? [topic] : []);
  const handlerRef = useRef(onMessage);
  const [listenerError, setListenerError] = useState<string>();

  useEffect(() => {
    handlerRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    setListenerError(undefined);
    if (!socket || !enabled || !topic || !isConnected) return;

    let listener: SocketListener | undefined;
    let cancelled = false;
    void socket
      .subscribe(topic, (data) => {
        if (!cancelled) handlerRef.current(data as T);
      })
      .then((created) => {
        if (cancelled) {
          void created.unsubscribe();
          return;
        }
        listener = created;
      })
      .catch((error) => {
        if (!cancelled) {
          setListenerError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
      void listener?.unsubscribe();
    };
  }, [enabled, isConnected, socket, topic]);

  const readiness = statuses[0];
  let status: SubscriptionStatus = "idle";
  if (active) {
    status = isConnected ? readiness?.status ?? "pending" : "pending";
    if (isConnected && listenerError !== undefined) status = "error";
  }
  const error = active && isConnected ? listenerError ?? readiness?.error : undefined;

  return useMemo(
    () => ({ isReady: status === "subscribed", status, error }),
    [error, status]
  );
}
