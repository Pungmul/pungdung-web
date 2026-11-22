"use client";

import { useEffect, useRef } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  useInitSocketConnect,
  useSocketConnectionState,
  useSocketForegroundReconnect,
  useSocketManager,
} from "@pungdung/worker-socket-bridge/react";

import { SocketProvider } from "@/core";
import {
  createSocketBrokerError,
  isSocketReconnectReason,
  reportAppError,
} from "@/core/config/report-app-error";
import { createAuthenticatedSocketConfig } from "@/core/config/socket";
import {
  nextSocketRecoveryToastState,
  SOCKET_RECOVERY_FAILURE_TOAST,
} from "@/core/config/socket/socket-recovery-toast";
import { useReportSocketRecoveryFailure } from "@/core/config/socket/useReportSocketRecoveryFailure";
import { recordChatRecoveryEvent } from "@/core/dev/chat-recovery-test/chat-recovery-trace";

import { chatQueries, chatSendQueue } from "@/features/chat";
import { lightningQueries } from "@/features/lightning";

import { Toast } from "@/shared/store";

import { ChatRecoveryTestDriver } from "./_ChatRecoveryTestDriver";
import { SocketTestToggle } from "./_SocketTestToggle";

import { useAuthenticatedSocketConnectConfig } from "@/features/auth/hooks/actions/useAuthenticatedSocketConnectConfig";
import { useSocketReconnectTokenRefresh } from "@/features/auth/hooks/actions/useSocketReconnectTokenRefresh";
import { authQueries } from "@/features/auth/queries";

function AuthenticatedSocketLifecycle({
  accessToken,
}: {
  accessToken: string | null;
}) {
  const resolveConnectConfig = useAuthenticatedSocketConnectConfig();
  const socket = useSocketManager();

  useEffect(() => {
    const stopSendingWhenDisconnected = () => {
      const isConnected = socket.getConnectionStatus();
      recordChatRecoveryEvent({ kind: "socket.store", detail: { isConnected } });
      if (isConnected) chatSendQueue.connected();
      else chatSendQueue.disconnect();
    };
    stopSendingWhenDisconnected();
    const unsubscribe = socket.storeSubscribe(stopSendingWhenDisconnected);
    return () => { unsubscribe(); };
  }, [socket]);

  useInitSocketConnect(accessToken, createAuthenticatedSocketConfig);
  useSocketForegroundReconnect(accessToken, createAuthenticatedSocketConfig, {
    resolveConnectConfig,
  });
  useSocketReconnectTokenRefresh();
  useReportSocketBrokerError();
  useReportSocketRecoveryFailure();
  useRefreshAfterWorkerFailure();
  useSocketRecoveryFailureToast();

  return null;
}

function useSocketRecoveryFailureToast() {
  const { phase, error } = useSocketConnectionState();
  const shownRef = useRef(false);

  useEffect(() => {
    const next = nextSocketRecoveryToastState({
      phase,
      error,
      alreadyShown: shownRef.current,
    });
    shownRef.current = next.alreadyShown;
    if (!next.show) {
      return;
    }
    Toast.show({
      type: "error",
      message: SOCKET_RECOVERY_FAILURE_TOAST,
    });
  }, [error, phase]);
}

function useRefreshAfterWorkerFailure() {
  const queryClient = useQueryClient();
  const { phase, error } = useSocketConnectionState();

  useEffect(() => {
    if (phase !== "failed" || error !== "worker-recovery-timeout") {
      return;
    }

    void queryClient.invalidateQueries(chatQueries.roomList());
    void queryClient.invalidateQueries(lightningQueries.lightningData());
    void queryClient.invalidateQueries(lightningQueries.participationStatus());
  }, [error, phase, queryClient]);
}

function useReportSocketBrokerError() {
  const connection = useSocketConnectionState();
  const lastReasonRef = useRef<string | null>(null);

  useEffect(() => {
    if (connection.phase !== "failed") {
      lastReasonRef.current = null;
      return;
    }
    const reason = connection.error;
    if (!reason || isSocketReconnectReason(reason)) {
      return;
    }
    if (lastReasonRef.current === reason) {
      return;
    }
    lastReasonRef.current = reason;
    reportAppError(createSocketBrokerError(reason), { boundary: "api" });
  }, [connection.phase, connection.error]);
}

export function AuthenticatedSocketProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { data: token } = useQuery(authQueries.token());
  const accessToken = token?.accessToken ?? null;

  return (
    <SocketProvider
      socketLifecycle={
        <AuthenticatedSocketLifecycle accessToken={accessToken} />
      }
    >
      {children}
      <SocketTestToggle />
      <ChatRecoveryTestDriver />
    </SocketProvider>
  );
}
