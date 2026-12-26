"use client";

import { useCallback, useEffect, useRef } from "react";

import type { CreateSocketConnectConfig } from "./useInitSocketConnect";
import type { SocketConfig } from "../../protocol";
import { createForegroundVisibilityTracker } from "../lib/foreground-visibility-tracker";
import { createSocketConnectionWatch } from "../lib/socket-connection-watch";
import {
  DEFAULT_CONNECTION_WATCH_INTERVAL_MS,
  DEFAULT_FOREGROUND_DEBOUNCE_MS,
  DEFAULT_MESSAGE_INACTIVITY_PROBE_MS,
  DEFAULT_RECOVERY_ACTION_COOLDOWN_MS,
  DEFAULT_STATE_CHECK_THROTTLE_MS,
  DEFAULT_TRANSPORT_FAILURE_DEBOUNCE_MS,
} from "../lib/socket-reconnect-config";
import { createSocketReconnectSession } from "../lib/socket-reconnect-session";
import { createTransportFailureRecoveryHandler } from "../lib/transport-failure-recovery-handler";
import { useSocketManager } from "../SocketManagerProvider";

type UseSocketForegroundReconnectOptions = {
  stateCheckThrottleMs?: number;
  recoveryActionCooldownMs?: number;
  connectionWatchIntervalMs?: number;
  messageInactivityProbeMs?: number;
  resolveConnectConfig?: () => Promise<SocketConfig>;
};

export function useSocketForegroundReconnect(
  accessToken: string | null | undefined,
  createConnectConfig: CreateSocketConnectConfig,
  options: UseSocketForegroundReconnectOptions = {}
) {
  const socket = useSocketManager();
  const sessionRef = useRef<ReturnType<typeof createSocketReconnectSession> | null>(
    null
  );
  const enabled = Boolean(accessToken || options.resolveConnectConfig);
  const stateCheckThrottleMs =
    options.stateCheckThrottleMs ?? DEFAULT_STATE_CHECK_THROTTLE_MS;
  const recoveryActionCooldownMs =
    options.recoveryActionCooldownMs ?? DEFAULT_RECOVERY_ACTION_COOLDOWN_MS;
  const connectionWatchIntervalMs =
    options.connectionWatchIntervalMs ?? DEFAULT_CONNECTION_WATCH_INTERVAL_MS;
  const messageInactivityProbeMs =
    options.messageInactivityProbeMs ?? DEFAULT_MESSAGE_INACTIVITY_PROBE_MS;
  const resolveConnectConfig = options.resolveConnectConfig;

  const resolveConfig = useCallback(async (): Promise<SocketConfig | null> => {
    if (resolveConnectConfig) {
      return resolveConnectConfig();
    }
    if (!accessToken) {
      return null;
    }
    return createConnectConfig(accessToken);
  }, [accessToken, createConnectConfig, resolveConnectConfig]);

  useEffect(() => {
    if (!accessToken && !resolveConnectConfig) {
      return;
    }

    const session = createSocketReconnectSession(
      (config) => socket.forceRecreateRuntime(config),
      () => socket.ensureWorkerAlive(),
      (config) => socket.recoverConnection(config),
      (checkOptions) =>
        checkOptions.trigger === "foreground"
          ? socket.checkConnectionState(undefined, [100, 200, 300])
          : socket.checkConnectionState(),
      resolveConfig,
      recoveryActionCooldownMs,
      stateCheckThrottleMs,
      () => socket.markRecoveryFailed()
    );

    const transportFailureHandler = createTransportFailureRecoveryHandler(
      DEFAULT_TRANSPORT_FAILURE_DEBOUNCE_MS,
      session.runStateCheck
    );

    sessionRef.current = session;

    const handleOnline = () => {
      session.runStateCheck({ trigger: "online", force: true });
    };

    socket.setTransportFailureHandler(
      transportFailureHandler.handleTransportFailure
    );
    window.addEventListener("online", handleOnline);

    const disposeWatch = createSocketConnectionWatch(
      (thresholdMs) => socket.shouldProbeForMessageInactivity(thresholdMs),
      messageInactivityProbeMs,
      connectionWatchIntervalMs,
      session.isStateCheckInFlight,
      session.runStateCheck
    );

    return () => {
      session.dispose();
      transportFailureHandler.dispose();
      sessionRef.current = null;
      socket.setTransportFailureHandler(null);
      window.removeEventListener("online", handleOnline);
      disposeWatch();
    };
  }, [
    accessToken,
    connectionWatchIntervalMs,
    messageInactivityProbeMs,
    recoveryActionCooldownMs,
    resolveConfig,
    resolveConnectConfig,
    socket,
    stateCheckThrottleMs,
  ]);

  // 복귀 중 토큰 갱신으로 세션이 교체되어도 같은 복귀를 다시 처리하지 않는다.
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const tracker = createForegroundVisibilityTracker(
      DEFAULT_FOREGROUND_DEBOUNCE_MS,
      () => {
        sessionRef.current?.runStateCheck({ trigger: "foreground", force: true });
      }
    );
    return tracker.dispose;
  }, [enabled, socket]);
}
