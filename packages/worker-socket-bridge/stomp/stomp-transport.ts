import { Client } from "@stomp/stompjs";
import SockJS from "sockjs-client";

import { HEARTBEAT_LOST_REASON } from "./constants";
import {
  resolveHeartbeatStaleThresholdMs,
  type StompLivenessTracker,
} from "./stomp-liveness";
import type { ConnectionPhase, SocketConfig } from "../src/protocol";

export type StompTransportRefs = {
  pendingReceipts: Map<string, () => void>;
  stompClient: Client | null;
  transportSocket: WebSocket | null;
};

export type ActivateStompTransportOptions = {
  config: SocketConfig;
  liveness: StompLivenessTracker;
  getPhase: () => ConnectionPhase;
  setPhase: (phase: ConnectionPhase) => void;
  notifyConnectionState: (
    phase: ConnectionPhase,
    isConnected: boolean,
    error?: string
  ) => void;
  onConnected: () => void;
  onWebSocketReconnecting: () => void;
  rejectPendingConnect: (error: unknown) => void;
};

function disposeStompTransportRefs(refs: StompTransportRefs): void {
  if (refs.stompClient) {
    refs.stompClient.deactivate();
    refs.stompClient = null;
  }
  refs.transportSocket = null;
}

export function activateStompTransport(
  refs: StompTransportRefs,
  options: ActivateStompTransportOptions
): void {
  const {
    config,
    liveness,
    getPhase,
    setPhase,
    notifyConnectionState,
    onConnected,
    onWebSocketReconnecting,
    rejectPendingConnect,
  } = options;

  disposeStompTransportRefs(refs);
  const receipts = new Map<string, () => void>();
  refs.pendingReceipts = receipts;

  liveness.setHeartbeatStaleThresholdMs(
    resolveHeartbeatStaleThresholdMs(config.stomp)
  );

  refs.stompClient = new Client({
    ...config.stomp,
    webSocketFactory: () => {
      const socket = new SockJS(config.url, undefined, config.sockJsOptions);
      refs.transportSocket = socket;
      return socket;
    },
    connectHeaders: config.headers ?? {},
    onUnhandledReceipt: (frame) => {
      const id = frame.headers["receipt-id"];
      if (id) receipts.get(id)?.();
    },
    onConnect: () => {
      liveness.touchServerActivity();
      setPhase("connected");
      notifyConnectionState("connected", true);
      onConnected();
    },
    onHeartbeatReceived: () => {
      liveness.touchServerActivity();
    },
    onHeartbeatLost: () => {
      setPhase("failed");
      notifyConnectionState("failed", false, HEARTBEAT_LOST_REASON);
    },
    onWebSocketClose: () => {
      receipts.clear();
      const phase = getPhase();
      if (phase === "disconnected" || phase === "failed") {
        return;
      }
      setPhase("reconnecting");
      onWebSocketReconnecting();
      notifyConnectionState("reconnecting", false);
    },
    onStompError: (error) => {
      setPhase("failed");
      notifyConnectionState("failed", false, String(error));
      rejectPendingConnect(error);
    },
    onWebSocketError: (error) => {
      setPhase("failed");
      notifyConnectionState("failed", false, String(error));
      rejectPendingConnect(error);
    },
  });

  refs.stompClient.activate();
}
