import { type StompSubscription } from "@stomp/stompjs";

import { buildStompConnectionProbe } from "../stomp/connection-probe";
import { SOCKET_CLOSE_PENDING_REASON, SOCKET_CLOSE_TIMEOUT_MS, SOCKET_NOT_CONNECTED_REASON } from "../stomp/constants";
import { formatWorkerError, safeParseMessageBody } from "../stomp/message-envelope-utils";
import { createStompLivenessTracker } from "../stomp/stomp-liveness";
import { createHubClientResponseDispatch } from "../stomp/stomp-response-dispatch";
import { buildDisconnected, buildMessage, buildPong } from "../stomp/stomp-response-emitters";
import {
  activateStompTransport,
  type StompTransportRefs,
} from "../stomp/stomp-transport";
import { subscribeTopicWithReceipt } from "../stomp/subscribe-topic-with-receipt";

import type {
  ConnectionPhase,
  QueuedPublish,
  QueuedSubscription,
  SocketConfig,
  TopicPayload,
  TopicSubscribeWaiter,
  TopicSubscriptionState,
  WorkerMessage,
  WorkerOutboundMessage,
} from "./shared/worker-message-types";

const SOCKET_CLOSED = 3;

type ClientId = number;

export type SharedStompHub = {
  connectClient(port: MessagePort): ClientId;
  handleMessage(data: WorkerMessage, clientId: ClientId): void;
  disconnectClient(clientId: ClientId): Promise<void>;
};

export function createSharedStompHub(terminateWorker: () => void = () => {}): SharedStompHub {
  let connectionPhase: ConnectionPhase = "idle";
  let transportGeneration = 0;
  let replaceVersion = 0;
  let loggedOut = false;
  const transportRefs: StompTransportRefs = {
    stompClient: null,
    transportSocket: null,
  };
  const liveness = createStompLivenessTracker();

  const connections = new Map<ClientId, MessagePort>();
  const topicSubscribers = new Map<string, Set<ClientId>>();
  const topicSubscriptions = new Map<string, StompSubscription>();
  const topicSubscriptionStates = new Map<string, TopicSubscriptionState>();
  const pendingTopicSubscribeAcks = new Map<string, TopicSubscribeWaiter[]>();
  const pendingSubscriptions = new Map<ClientId, QueuedSubscription[]>();
  const pendingPublishes = new Map<ClientId, QueuedPublish[]>();
  const pendingConnectCommands = new Map<ClientId, string[]>();

  const getStompClient = () => transportRefs.stompClient;

  function sendToClient(clientId: ClientId, message: WorkerOutboundMessage): void {
    const port = connections.get(clientId);
    if (!port) {
      return;
    }
    if (
      message.type !== "CONNECTED" &&
      message.type !== "CONNECTION_STATE" &&
      message.type !== "SUBSCRIBED" &&
      message.type !== "SUBSCRIPTION_STATE"
    ) {
      port.postMessage(message);
      return;
    }
    const data = message.data && typeof message.data === "object" ? message.data : {};
    port.postMessage({
      ...message,
      data: { ...data, transportGeneration },
    });
  }

  const clientDispatch = createHubClientResponseDispatch(sendToClient);

  function broadcastConnectionState(
    phase: ConnectionPhase,
    isConnected: boolean,
    error?: string
  ): void {
    connections.forEach((_port, clientId) => {
      clientDispatch.connectionState(clientId, phase, isConnected, error);
    });
  }

  function enqueueConnectCommand(
    clientId: ClientId,
    commandId: string | null
  ): void {
    if (!commandId) {
      return;
    }
    const commands = pendingConnectCommands.get(clientId) ?? [];
    commands.push(commandId);
    pendingConnectCommands.set(clientId, commands);
  }

  function flushConnectAcks(clientId: ClientId): void {
    const commandIds = pendingConnectCommands.get(clientId) ?? [];
    commandIds.forEach((commandId) => {
      clientDispatch.connected(clientId, commandId);
    });
    pendingConnectCommands.delete(clientId);
  }

  function flushAllConnectAcks(): void {
    pendingConnectCommands.forEach((_commandIds, clientId) => {
      flushConnectAcks(clientId);
    });
  }

  function rejectPendingConnect(error: unknown): void {
    pendingConnectCommands.forEach((commandIds, clientId) => {
      commandIds.forEach((commandId) => {
        clientDispatch.commandError(clientId, commandId, error);
      });
    });
    pendingConnectCommands.clear();
  }

  function confirmTopicSubscription(topic: string): void {
    if (!topicSubscriptions.has(topic)) {
      return;
    }
    topicSubscriptionStates.set(topic, { status: "subscribed" });
    const waiters = pendingTopicSubscribeAcks.get(topic) ?? [];
    pendingTopicSubscribeAcks.delete(topic);
    const waiterClients = new Set(waiters.map((waiter) => waiter.clientId));
    waiters.forEach((waiter) => {
      clientDispatch.subscribed(waiter.clientId, topic, waiter.commandId);
    });
    topicSubscribers.get(topic)?.forEach((subscriberId) => {
      if (waiterClients.has(subscriberId)) {
        return;
      }
      clientDispatch.subscribed(subscriberId, topic, null);
    });
  }

  function attachStompTopicSubscription(topic: string): void {
    const stompClient = getStompClient();
    if (!stompClient?.connected) {
      throw new Error("STOMP is not connected");
    }

    subscribeTopicWithReceipt({
      client: stompClient,
      topic,
      onMessage: (message) => {
        liveness.touchServerActivity();
        const messageData = safeParseMessageBody(message.body);
        const subscribersForTopic = topicSubscribers.get(topic);
        if (!subscribersForTopic) {
          return;
        }
        subscribersForTopic.forEach((subscriberId) => {
          sendToClient(subscriberId, buildMessage(topic, messageData));
        });
      },
      track: (subscription) => {
        topicSubscriptions.set(topic, subscription);
        topicSubscriptionStates.set(topic, { status: "pending" });
      },
      isCurrent: (subscription) =>
        getStompClient() === stompClient &&
        topicSubscriptions.get(topic) === subscription,
      onConfirmed: () => {
        confirmTopicSubscription(topic);
      },
    });
  }

  function resubscribeActiveTopics(): void {
    if (!getStompClient()?.connected || topicSubscribers.size === 0) {
      return;
    }

    topicSubscriptions.clear();

    for (const topic of topicSubscribers.keys()) {
      topicSubscriptionStates.set(topic, { status: "pending" });
      topicSubscribers.get(topic)?.forEach((subscriberId) => {
        clientDispatch.subscriptionState(subscriberId, topic, "pending", null);
      });
      try {
        attachStompTopicSubscription(topic);
      } catch (error) {
        const message = formatWorkerError(error);
        topicSubscriptionStates.set(topic, { status: "error", error: message });
        rejectTopicSubscribeAcks(topic, message);
        const subscribersForTopic = topicSubscribers.get(topic);
        subscribersForTopic?.forEach((subscriberId) => {
          clientDispatch.subscriptionState(
            subscriberId,
            topic,
            "error",
            null,
            message
          );
        });
      }
    }
  }

  function retryPendingSubscriptions(): void {
    pendingSubscriptions.forEach((queuedSubscriptions, clientId) => {
      queuedSubscriptions.forEach((queuedItem) => {
        subscribeToTopic({ topic: queuedItem.topic }, clientId, queuedItem.commandId);
      });
    });
    pendingSubscriptions.clear();
  }

  function retryPendingPublishes(): void {
    pendingPublishes.forEach((queuedPublishes, clientId) => {
      queuedPublishes.forEach((queuedItem) => {
        publishMessage(
          { topic: queuedItem.topic, message: queuedItem.message },
          clientId,
          queuedItem.commandId
        );
      });
    });
    pendingPublishes.clear();
  }

  function connectWebSocket(
    config: SocketConfig,
    clientId: ClientId,
    commandId: string | null
  ): void {
    enqueueConnectCommand(clientId, commandId);

    if (getStompClient()?.connected && connectionPhase === "connected") {
      clientDispatch.connectionState(clientId, "connected", true);
      flushConnectAcks(clientId);
      return;
    }

    if (connectionPhase === "connecting" || connectionPhase === "reconnecting") {
      clientDispatch.connectionState(clientId, connectionPhase, false);
      return;
    }

    connectionPhase =
      connectionPhase === "connected" ? "reconnecting" : "connecting";
    transportGeneration += 1;
    const generation = transportGeneration;
    const isCurrentTransport = () => !loggedOut && generation === transportGeneration;
    broadcastConnectionState(connectionPhase, false);

    activateStompTransport(transportRefs, {
      config,
      liveness,
      getPhase: () => isCurrentTransport() ? connectionPhase : "disconnected",
      setPhase: (phase) => {
        if (isCurrentTransport()) connectionPhase = phase;
      },
      notifyConnectionState: (phase, connected, error) => {
        if (isCurrentTransport()) broadcastConnectionState(phase, connected, error);
      },
      onConnected: () => {
        if (!isCurrentTransport()) return;
        flushAllConnectAcks();
        resubscribeActiveTopics();
        retryPendingSubscriptions();
        retryPendingPublishes();
      },
      onWebSocketReconnecting: () => {
        if (!isCurrentTransport()) return;
        topicSubscriptions.clear();
        topicSubscribers.forEach((_subscribers, topic) => {
          const state = topicSubscriptionStates.get(topic);
          if (state?.status === "subscribed" || state?.status === "pending") {
            topicSubscriptionStates.set(topic, { status: "pending" });
          }
        });
      },
      rejectPendingConnect: (error) => { if (isCurrentTransport()) rejectPendingConnect(error); },
    });
  }

  function subscribeToTopic(
    data: TopicPayload,
    clientId: ClientId,
    commandId: string | null
  ): void {
    const topic = data?.topic;
    if (!topic) {
      clientDispatch.commandError(
        clientId,
        commandId,
        "Topic is required for subscribe"
      );
      return;
    }

    if (!getStompClient()?.connected) {
      const queued = pendingSubscriptions.get(clientId) ?? [];
      queued.push({ topic, commandId });
      pendingSubscriptions.set(clientId, queued);
      clientDispatch.subscriptionState(clientId, topic, "pending", commandId);
      clientDispatch.retrying(
        clientId,
        "SUBSCRIBE",
        topic,
        commandId,
        SOCKET_NOT_CONNECTED_REASON
      );
      return;
    }

    let subscribers = topicSubscribers.get(topic);
    if (!subscribers) {
      subscribers = new Set();
      topicSubscribers.set(topic, subscribers);
    }
    subscribers.add(clientId);

    const topicState = topicSubscriptionStates.get(topic);
    if (
      topicState?.status === "subscribed" &&
      topicSubscriptions.has(topic) &&
      getStompClient()?.connected
    ) {
      clientDispatch.subscribed(clientId, topic, commandId);
      return;
    }

    if (topicState?.status === "pending") {
      enqueueTopicSubscribeAck(topic, clientId, commandId);
      clientDispatch.subscriptionState(clientId, topic, "pending", commandId);
      return;
    }

    topicSubscriptionStates.set(topic, { status: "pending" });
    enqueueTopicSubscribeAck(topic, clientId, commandId);
    clientDispatch.subscriptionState(clientId, topic, "pending", commandId);

    try {
      attachStompTopicSubscription(topic);
    } catch (error) {
      const message = formatWorkerError(error);
      topicSubscriptionStates.set(topic, { status: "error", error: message });
      rejectTopicSubscribeAcks(topic, message);
    }
  }

  function unsubscribeFromTopic(data: TopicPayload, clientId: ClientId): void {
    const topic = data?.topic;
    if (!topic) {
      return;
    }

    const subscribers = topicSubscribers.get(topic);
    if (!subscribers) {
      return;
    }

    subscribers.delete(clientId);
    removeTopicSubscribeAck(topic, clientId);

    if (subscribers.size === 0) {
      topicSubscribers.delete(topic);
      const stompSubscription = topicSubscriptions.get(topic);
      if (
        stompSubscription &&
        typeof stompSubscription.unsubscribe === "function"
      ) {
        stompSubscription.unsubscribe();
      }
      topicSubscriptions.delete(topic);
      topicSubscriptionStates.delete(topic);
      pendingTopicSubscribeAcks.delete(topic);
    }
  }

  function publishMessage(
    data: TopicPayload,
    clientId: ClientId,
    commandId: string | null
  ): void {
    const topic = data?.topic;
    if (!topic) {
      clientDispatch.commandError(
        clientId,
        commandId,
        "Topic is required for publish"
      );
      return;
    }

    const stompClient = getStompClient();
    if (!stompClient?.connected) {
      const queued = pendingPublishes.get(clientId) ?? [];
      queued.push({
        topic,
        message: data?.message,
        commandId,
      });
      pendingPublishes.set(clientId, queued);
      clientDispatch.retrying(
        clientId,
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
      clientDispatch.published(clientId, topic, commandId);
    } catch (error) {
      clientDispatch.publishState(
        clientId,
        topic,
        "error",
        commandId,
        formatWorkerError(error)
      );
      clientDispatch.commandError(clientId, commandId, error);
    }
  }

  async function replaceConnection(
    config: SocketConfig,
    clientId: ClientId,
    commandId: string | null
  ): Promise<void> {
    const version = ++replaceVersion;
    topicSubscriptions.clear();
    pendingTopicSubscribeAcks.forEach((waiters, topic) => {
      waiters.forEach((waiter) => {
        if (waiter.commandId) {
          clientDispatch.commandError(
            waiter.clientId,
            waiter.commandId,
            "Subscription replaced"
          );
        }
      });
      topicSubscribers.get(topic)?.forEach((subscriberId) => {
        clientDispatch.subscriptionState(subscriberId, topic, "pending", null);
      });
    });
    pendingTopicSubscribeAcks.clear();
    connectionPhase = "reconnecting";
    broadcastConnectionState("reconnecting", false);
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
    connectWebSocket(config, clientId, commandId);
  }

  async function disconnectClient(clientId: ClientId, commandId: string | null = null): Promise<void> {
    topicSubscribers.forEach((subscribers, topic) => {
      subscribers.delete(clientId);
      removeTopicSubscribeAck(topic, clientId);
      if (subscribers.size === 0) {
        topicSubscribers.delete(topic);
        const subscription = topicSubscriptions.get(topic);
        if (subscription && typeof subscription.unsubscribe === "function") {
          subscription.unsubscribe();
        }
        topicSubscriptions.delete(topic);
        topicSubscriptionStates.delete(topic);
        pendingTopicSubscribeAcks.delete(topic);
      }
    });

    pendingSubscriptions.delete(clientId);
    pendingPublishes.delete(clientId);
    pendingConnectCommands.delete(clientId);
    const isLastClient = connections.size === 1;

    if (isLastClient && transportRefs.stompClient) {
      connectionPhase = "disconnected";
      const previous = transportRefs.stompClient;
      const version = replaceVersion;
      await previous.deactivate();
      if (version !== replaceVersion || transportRefs.stompClient !== previous) return;
      transportRefs.stompClient = null;
      transportRefs.transportSocket = null;
      liveness.resetServerActivity();
      topicSubscribers.clear();
      topicSubscriptions.clear();
      topicSubscriptionStates.clear();
      pendingTopicSubscribeAcks.clear();
      pendingSubscriptions.clear();
      pendingPublishes.clear();
    }

    sendToClient(clientId, buildDisconnected(commandId));
    connections.delete(clientId);
  }

  function enqueueTopicSubscribeAck(
    topic: string,
    clientId: ClientId,
    commandId: string | null
  ): void {
    const waiters = pendingTopicSubscribeAcks.get(topic) ?? [];
    waiters.push({ clientId, commandId });
    pendingTopicSubscribeAcks.set(topic, waiters);
  }

  function rejectTopicSubscribeAcks(topic: string, error: string): void {
    const waiters = pendingTopicSubscribeAcks.get(topic) ?? [];
    waiters.forEach((waiter) => {
      clientDispatch.subscriptionState(
        waiter.clientId,
        topic,
        "error",
        waiter.commandId,
        error
      );
      if (waiter.commandId) {
        clientDispatch.commandError(waiter.clientId, waiter.commandId, error);
      }
    });
    pendingTopicSubscribeAcks.delete(topic);
  }

  function removeTopicSubscribeAck(topic: string, clientId: ClientId): void {
    const waiters = pendingTopicSubscribeAcks.get(topic);
    if (!waiters || waiters.length === 0) {
      return;
    }
    const removed = waiters.filter((waiter) => waiter.clientId === clientId);
    const remaining = waiters.filter((waiter) => waiter.clientId !== clientId);
    removed.forEach((waiter) => {
      if (waiter.commandId) {
        clientDispatch.commandError(clientId, waiter.commandId, "Subscription cancelled");
      }
    });
    if (remaining.length === 0) {
      pendingTopicSubscribeAcks.delete(topic);
      return;
    }
    pendingTopicSubscribeAcks.set(topic, remaining);
  }

  function connectClient(port: MessagePort): ClientId {
    const clientId = Date.now() + Math.random();
    connections.set(clientId, port);
    port.addEventListener("message", (messageEvent: MessageEvent<WorkerMessage>) => {
      handleMessage(messageEvent.data, clientId);
    });
    port.start();
    return clientId;
  }

  function handleMessage(data: WorkerMessage, clientId: ClientId): void {
    const { type, data: messageData, commandId = null } = data;
    if (!connections.has(clientId)) return;

    if (loggedOut) {
      if (commandId) clientDispatch.commandError(clientId, commandId, SOCKET_CLOSE_PENDING_REASON);
      return;
    }

    switch (type) {
      case "PING":
        sendToClient(clientId, {
          ...buildPong(
            buildStompConnectionProbe(
              transportRefs.stompClient,
              connectionPhase,
              transportRefs.transportSocket,
              liveness
            ),
            commandId ?? null
          ),
          clientId,
        });
        break;
      case "CONNECT":
        connectWebSocket(messageData as SocketConfig, clientId, commandId ?? null);
        break;
      case "RECONNECT":
        void replaceConnection(messageData as SocketConfig, clientId, commandId ?? null);
        break;
      case "SUBSCRIBE":
        subscribeToTopic(messageData as TopicPayload, clientId, commandId ?? null);
        break;
      case "UNSUBSCRIBE":
        unsubscribeFromTopic(messageData as TopicPayload, clientId);
        break;
      case "SEND_MESSAGE":
        publishMessage(messageData as TopicPayload, clientId, commandId ?? null);
        break;
      case "DISCONNECT":
        if (messageData && typeof messageData === "object" && "forceLogout" in messageData && messageData.forceLogout === true) {
          loggedOut = true;
          replaceVersion += 1;
          transportGeneration += 1;
          const previous = transportRefs.stompClient;
          const previousSocket = transportRefs.transportSocket;
          transportRefs.stompClient = null;
          transportRefs.transportSocket = null;
          connectionPhase = "disconnected";
          liveness.resetServerActivity();
          topicSubscribers.clear();
          topicSubscriptions.clear();
          topicSubscriptionStates.clear();
          pendingTopicSubscribeAcks.clear();
          pendingSubscriptions.clear();
          pendingPublishes.clear();
          pendingConnectCommands.clear();
          let closeTimer: ReturnType<typeof setTimeout> | undefined;
          const finishIfClosed = () => {
            if (previousSocket && previousSocket.readyState !== SOCKET_CLOSED) return;
            if (closeTimer) clearTimeout(closeTimer);
            previousSocket?.removeEventListener("close", finishIfClosed);
            const port = connections.get(clientId);
            if (port) {
              sendToClient(clientId, buildDisconnected(commandId ?? null));
              port.close();
              connections.delete(clientId);
            }
            loggedOut = false;
          };
          previousSocket?.addEventListener("close", finishIfClosed);
          const closePreviousSocket = () => {
            try { previousSocket?.close(); } catch { return; }
          };
          try {
            void Promise.resolve(previous?.deactivate({ force: true })).catch(closePreviousSocket);
          } catch {
            closePreviousSocket();
          }
          closePreviousSocket();
          connections.forEach((port, id) => {
            if (id === clientId) return;
            sendToClient(id, buildDisconnected(null));
            port.close();
            connections.delete(id);
          });
          finishIfClosed();
          if (loggedOut) {
            closeTimer = setTimeout(() => {
              previousSocket?.removeEventListener("close", finishIfClosed);
              const replacementWorkerName = crypto.randomUUID();
              connections.forEach((port, id) => {
                sendToClient(id, {
                  ...buildDisconnected(id === clientId ? commandId ?? null : null),
                  data: { replacementWorkerName },
                });
                port.close();
                connections.delete(id);
              });
              terminateWorker();
            }, SOCKET_CLOSE_TIMEOUT_MS);
          }
        } else {
          void disconnectClient(clientId, commandId ?? null);
        }
        break;
    }
  }

  return {
    connectClient,
    handleMessage,
    disconnectClient,
  };
}
