import { type StompSubscription } from "@stomp/stompjs";

import { buildStompConnectionProbe } from "./connection-probe";
import { SOCKET_NOT_CONNECTED_REASON } from "./constants";
import { formatWorkerError, safeParseMessageBody } from "./message-envelope-utils";
import { createStompLivenessTracker } from "./stomp-liveness";
import { createSessionResponseDispatch } from "./stomp-response-dispatch";
import { buildMessage } from "./stomp-response-emitters";
import {
  activateStompTransport,
  type StompTransportRefs,
} from "./stomp-transport";
import { releaseExpiredSubscription, subscribeTopicWithReceipt } from "./subscribe-topic-with-receipt";
import type {
  CommandEnvelope,
  ConnectionPhase,
  PongPayload,
  ResponseEnvelope,
  SocketConfig,
} from "../src/protocol";
import type {
  QueuedPublish,
  QueuedSubscription,
  TopicPayload,
} from "../workers/shared/worker-message-types";

export type StompSession = {
  handleCommand(envelope: CommandEnvelope): void;
  getConnectionProbe(): PongPayload;
  dispose(): void;
};

export function createStompSession(
  emit: (message: ResponseEnvelope) => void
): StompSession {
  let connectionPhase: ConnectionPhase = "idle";
  let transportGeneration = 0;
  let replaceVersion = 0;
  const emitTracked = (message: ResponseEnvelope) => {
    if (
      message.type !== "CONNECTED" &&
      message.type !== "CONNECTION_STATE" &&
      message.type !== "SUBSCRIBED" &&
      message.type !== "SUBSCRIPTION_STATE"
    ) {
      emit(message);
      return;
    }
    const data =
      message.data && typeof message.data === "object" ? message.data : {};
    emit({
      ...message,
      data: { ...data, transportGeneration },
    });
  };
  const transportRefs: StompTransportRefs = {
    pendingReceipts: new Map(),
    stompClient: null,
    transportSocket: null,
  };
  const liveness = createStompLivenessTracker();
  const dispatch = createSessionResponseDispatch(emitTracked);
  const subscriptions = new Map<string, StompSubscription>();
  const confirmedTopics = new Set<string>();
  const pendingTopicAcks = new Map<string, Array<string | null>>();
  const activeTopics = new Set<string>();
  const pendingSubscriptions: QueuedSubscription[] = [];
  const pendingPublishes: QueuedPublish[] = [];
  const pendingConnectCommands: string[] = [];

  const getStompClient = () => transportRefs.stompClient;

  const flushConnectAcks = () => {
    if (pendingConnectCommands.length === 0) {
      return;
    }
    const commands = pendingConnectCommands.splice(
      0,
      pendingConnectCommands.length
    );
    commands.forEach((commandId) => {
      dispatch.connected(commandId);
    });
  };

  const rejectPendingConnect = (error: unknown) => {
    if (pendingConnectCommands.length === 0) {
      return;
    }
    const commands = pendingConnectCommands.splice(
      0,
      pendingConnectCommands.length
    );
    commands.forEach((commandId) => {
      dispatch.commandError(commandId, error);
    });
  };

  const failTopicAcks = (topic: string, error: unknown) => {
    const waiters = pendingTopicAcks.get(topic) ?? [];
    pendingTopicAcks.delete(topic);
    confirmedTopics.delete(topic);
    waiters.forEach((commandId) => {
      dispatch.subscriptionState(topic, "error", commandId, formatWorkerError(error));
      if (commandId) {
        dispatch.commandError(commandId, error);
      }
    });
  };

  const confirmTopic = (topic: string) => {
    if (!subscriptions.has(topic)) {
      return;
    }
    confirmedTopics.add(topic);
    const waiters = pendingTopicAcks.get(topic) ?? [];
    pendingTopicAcks.delete(topic);
    if (waiters.length === 0) {
      dispatch.subscribed(topic, null);
      return;
    }
    waiters.forEach((commandId) => {
      dispatch.subscribed(topic, commandId);
    });
  };

  const attachStompTopicSubscription = (topic: string): void => {
    const stompClient = getStompClient();
    if (!stompClient?.connected) {
      throw new Error("STOMP is not connected");
    }

    subscribeTopicWithReceipt({
      client: stompClient,
      receipts: transportRefs.pendingReceipts,
      topic,
      onMessage: (message) => {
        liveness.touchServerActivity();
        emitTracked(buildMessage(topic, safeParseMessageBody(message.body)));
      },
      track: (subscription) => {
        subscriptions.set(topic, subscription);
        activeTopics.add(topic);
      },
      isCurrent: (subscription) =>
        getStompClient() === stompClient && subscriptions.get(topic) === subscription,
      onConfirmed: () => {
        confirmTopic(topic);
      },
    });
  };

  const resubscribeActiveTopics = () => {
    if (!getStompClient()?.connected || activeTopics.size === 0) {
      return;
    }

    transportRefs.pendingReceipts.clear();
    subscriptions.clear();
    confirmedTopics.clear();

    for (const topic of activeTopics) {
      dispatch.subscriptionState(topic, "pending", null);
      try {
        attachStompTopicSubscription(topic);
      } catch (error) {
        subscriptions.delete(topic);
        activeTopics.delete(topic);
        failTopicAcks(topic, error);
        if (!pendingTopicAcks.has(topic)) {
          dispatch.subscriptionState(topic, "error", null, formatWorkerError(error));
        }
      }
    }
  };

  const retryPendingSubscriptions = () => {
    if (pendingSubscriptions.length === 0) {
      return;
    }
    const queued = pendingSubscriptions.splice(0, pendingSubscriptions.length);
    queued.forEach((queuedItem) => {
      subscribeToTopic({ topic: queuedItem.topic }, queuedItem.commandId);
    });
  };

  const retryPendingPublishes = () => {
    if (pendingPublishes.length === 0) {
      return;
    }
    const queued = pendingPublishes.splice(0, pendingPublishes.length);
    queued.forEach((queuedItem) => {
      publishMessage(
        { topic: queuedItem.topic, message: queuedItem.message },
        queuedItem.commandId
      );
    });
  };

  const connectWebSocket = (config: SocketConfig, commandId: string | null) => {
    if (commandId) {
      pendingConnectCommands.push(commandId);
    }

    if (getStompClient()?.connected) {
      flushConnectAcks();
      dispatch.connectionState("connected", true);
      return;
    }

    if (connectionPhase === "connecting" || connectionPhase === "reconnecting") {
      dispatch.connectionState(connectionPhase, false);
      return;
    }

    connectionPhase =
      connectionPhase === "connected" ? "reconnecting" : "connecting";
    transportGeneration += 1;
    dispatch.connectionState(connectionPhase, false);

    activateStompTransport(transportRefs, {
      config,
      liveness,
      getPhase: () => connectionPhase,
      setPhase: (phase) => {
        connectionPhase = phase;
      },
      notifyConnectionState: (phase, isConnected, error) => {
        dispatch.connectionState(phase, isConnected, error);
      },
      onConnected: () => {
        flushConnectAcks();
        resubscribeActiveTopics();
        retryPendingSubscriptions();
        retryPendingPublishes();
      },
      onWebSocketReconnecting: () => {
        transportRefs.pendingReceipts.clear();
        subscriptions.clear();
        confirmedTopics.clear();
      },
      rejectPendingConnect,
    });
  };

  function subscribeToTopic(data: TopicPayload, commandId: string | null): void {
    const topic = data?.topic;
    if (!topic) {
      dispatch.commandError(commandId, "Topic is required for subscribe");
      return;
    }

    const stompClient = getStompClient();
    if (!stompClient?.connected) {
      pendingSubscriptions.push({ topic, commandId });
      dispatch.subscriptionState(topic, "pending", commandId);
      dispatch.retrying(
        "SUBSCRIBE",
        topic,
        commandId,
        SOCKET_NOT_CONNECTED_REASON
      );
      return;
    }

    if (
      confirmedTopics.has(topic) &&
      subscriptions.has(topic) &&
      getStompClient() === stompClient
    ) {
      dispatch.subscribed(topic, commandId);
      return;
    }

    const previous = subscriptions.get(topic);
    if (previous) {
      try {
        if (releaseExpiredSubscription(previous)) {
          subscriptions.delete(topic);
          failTopicAcks(topic, "Subscription receipt timed out");
        }
      } catch (error) {
        dispatch.commandError(commandId, error);
        return;
      }
    }

    const waiters = pendingTopicAcks.get(topic) ?? [];
    waiters.push(commandId);
    pendingTopicAcks.set(topic, waiters);
    dispatch.subscriptionState(topic, "pending", commandId);
    if (subscriptions.has(topic)) {
      return;
    }

    try {
      attachStompTopicSubscription(topic);
    } catch (error) {
      failTopicAcks(topic, error);
    }
  }

  function unsubscribeFromTopic(data: TopicPayload): void {
    const topic = data?.topic;
    if (!topic) {
      return;
    }

    const subscription = subscriptions.get(topic);
    if (subscription && typeof subscription.unsubscribe === "function") {
      subscription.unsubscribe();
    }
    subscriptions.delete(topic);
    confirmedTopics.delete(topic);
    const waiters = pendingTopicAcks.get(topic) ?? [];
    pendingTopicAcks.delete(topic);
    activeTopics.delete(topic);
    waiters.forEach((commandId) => {
      if (commandId) {
        dispatch.commandError(commandId, "Subscription cancelled");
      }
    });
  }

  function publishMessage(data: TopicPayload, commandId: string | null): void {
    const topic = data?.topic;
    if (!topic) {
      dispatch.commandError(commandId, "Topic is required for publish");
      return;
    }

    const stompClient = getStompClient();
    if (!stompClient?.connected) {
      pendingPublishes.push({ topic, message: data?.message, commandId });
      dispatch.retrying(
        "SEND_MESSAGE",
        topic,
        commandId,
        SOCKET_NOT_CONNECTED_REASON
      );
      return;
    }

    try {
      stompClient.publish({
        destination: topic,
        body: JSON.stringify(data?.message ?? null),
      });
      dispatch.published(topic, commandId);
    } catch (error) {
      dispatch.publishState(topic, "error", commandId, formatWorkerError(error));
      dispatch.commandError(commandId, error);
    }
  }

  async function replaceConnection(
    config: SocketConfig,
    commandId: string | null
  ): Promise<void> {
    const version = ++replaceVersion;
    transportRefs.pendingReceipts.clear();
    subscriptions.clear();
    confirmedTopics.clear();
    pendingTopicAcks.forEach((waiters, topic) => {
      waiters.forEach((pendingCommandId) => {
        if (pendingCommandId) {
          dispatch.commandError(pendingCommandId, "Subscription replaced");
        }
      });
      void topic;
    });
    pendingTopicAcks.clear();
    connectionPhase = "reconnecting";
    dispatch.connectionState("reconnecting", false);
    const previous = transportRefs.stompClient;
    if (previous) {
      await previous.deactivate();
      if (transportRefs.stompClient === previous) {
        transportRefs.stompClient = null;
        transportRefs.transportSocket = null;
      }
    }
    if (version !== replaceVersion) {
      return;
    }
    connectionPhase = "idle";
    connectWebSocket(config, commandId);
  }

  async function disconnectWebSocket(commandId: string | null = null): Promise<void> {
    connectionPhase = "disconnected";
    dispatch.connectionState("disconnected", false);
    if (transportRefs.stompClient) {
      await transportRefs.stompClient.deactivate();
      transportRefs.stompClient = null;
      transportRefs.transportSocket = null;
      liveness.resetServerActivity();
      transportRefs.pendingReceipts.clear();
      subscriptions.clear();
      confirmedTopics.clear();
      pendingTopicAcks.clear();
      activeTopics.clear();
      pendingSubscriptions.length = 0;
      pendingPublishes.length = 0;
    }
    dispatch.disconnected(commandId);
  }

  return {
    getConnectionProbe: (): PongPayload =>
      buildStompConnectionProbe(
        transportRefs.stompClient,
        connectionPhase,
        transportRefs.transportSocket,
        liveness
      ),

    handleCommand(envelope: CommandEnvelope) {
      const { type, data, commandId = null } = envelope;

      switch (type) {
        case "CONNECT":
          connectWebSocket(data as SocketConfig, commandId ?? null);
          break;
        case "RECONNECT":
          void replaceConnection(data as SocketConfig, commandId ?? null);
          break;
        case "SUBSCRIBE":
          subscribeToTopic(data as TopicPayload, commandId ?? null);
          break;
        case "UNSUBSCRIBE":
          unsubscribeFromTopic(data as TopicPayload);
          break;
        case "SEND_MESSAGE":
          publishMessage(data as TopicPayload, commandId ?? null);
          break;
        case "DISCONNECT":
          void disconnectWebSocket(commandId);
          break;
      }
    },

    dispose() {
      disconnectWebSocket();
      pendingConnectCommands.length = 0;
    },
  };
}
