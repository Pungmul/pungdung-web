import { ConnectionStatusStore } from "./connection-status-store";
import { SocketConnectionLifecycle } from "./socket-connection";
import {
  type SocketConnectionStateCheck,
  SocketProbe,
} from "./socket-probe";
import { SocketPushHandler } from "./socket-push-handler";
import {
  SocketSnapshotStore,
  type TopicReadinessEntry,
} from "./socket-snapshot";
import { SocketSubscriptions } from "./socket-subscriptions";
import { runSubscriptionRecovery, withTimeout } from "./subscription-recovery";
import { TopicBuffer } from "./topic-buffer";
import { SUBSCRIPTION_RECEIPT_TIMEOUT_MS } from "../../stomp/constants";
import type {
  SocketConfig,
  SocketConnectionStatus,
  SocketListener,
  SubscriptionStatus,
} from "../protocol";
import {
  createSocketBridge,
  type SocketBridge,
} from "../rpc/create-socket-bridge";
import type { CreateSocketRuntimeOptions, SocketRuntime } from "../runtime";

export type { SocketConnectionStateCheck } from "./socket-probe";

export type CreateSocketManagerOptions = CreateSocketRuntimeOptions & {
  /** 소켓 명령 요청이 응답을 기다리는 최대 시간(ms) */
  commandTimeoutMs?: number;
  /** 마지막 리스너 해제 후 worker UNSUBSCRIBE를 미루는 시간(ms) */
  graceMs?: number;
  /** 모든 로컬 구독이 사라진 뒤 연결을 종료하기까지의 시간(ms). 0이면 종료하지 않음 */
  idleDisconnectMs?: number;
  /** 토픽별로 보관할 수신 메시지의 최대 개수 */
  maxMessagesPerTopic?: number;
  /** 구독 중인데 inbound MESSAGE가 이 시간 동안 없으면 probe 대상 */
  messageInactivityProbeMs?: number;
  /** runtime 실행 방식이 변경될 때 호출되는 콜백 */
  onRuntimeChange?: (mode: SocketRuntime["mode"]) => void;
};

const DEFAULT_COMMAND_TIMEOUT_MS = 30_000;
const DEFAULT_GRACE_MS = 30_000;
const MAX_TOPIC_RETRY_DELAY_MS = 30_000;
const DEFAULT_IDLE_DISCONNECT_MS = 60_000;
const DEFAULT_MAX_MESSAGES_PER_TOPIC = 100;
const DEFAULT_PUBLISH_COMMAND_TIMEOUT_MS = 8_000;

export class SocketManager {
  private readonly connectionStatusStore: ConnectionStatusStore;
  private bridge: SocketBridge;
  private readonly managerOptions: CreateSocketManagerOptions;
  private readonly topicBuffer: TopicBuffer;
  private transportFailureHandler: ((error: unknown) => void) | null = null;
  private readonly subscriptions: SocketSubscriptions;
  private readonly snapshotStore: SocketSnapshotStore;
  private readonly probe: SocketProbe;
  private readonly pushHandler: SocketPushHandler;
  private readonly connection: SocketConnectionLifecycle;
  private recoveryVersion = 0;
  private recoveryToken = 0;
  private recoveryPromise: Promise<void> | null = null;
  private recoveryController: AbortController | null = null;
  private readonly topicTimers = new Map<string, {
    status: "pending" | "error";
    timer: ReturnType<typeof setTimeout>;
  }>();
  private readonly topicRetryDelays = new Map<string, number>();
  private idleDisconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: CreateSocketManagerOptions = {}) {
    this.managerOptions = options;
    this.topicBuffer = new TopicBuffer({
      graceMs: options.graceMs ?? DEFAULT_GRACE_MS,
      maxMessagesPerTopic:
        options.maxMessagesPerTopic ?? DEFAULT_MAX_MESSAGES_PER_TOPIC,
    });

    let snapshotStore: SocketSnapshotStore;
    this.connectionStatusStore = new ConnectionStatusStore(
      { phase: "idle", isConnected: false },
      () => {
        if (!this.getConnectionStatus()) this.subscriptions.cancelRequests();
        snapshotStore.notifyStateSubscriptions();
        this.syncTopicTimers();
      }
    );
    this.subscriptions = new SocketSubscriptions({
      topicBuffer: this.topicBuffer,
      hasRuntime: () => this.connection.hasRuntime(),
      ensureConnected: () => this.connection.ensureConnected(),
      invokeSubscribe: async (topic) => {
        await withTimeout(this.bridge.invoke("SUBSCRIBE", { topic }), SUBSCRIPTION_RECEIPT_TIMEOUT_MS);
      },
      postUnsubscribe: (topic) => this.bridge.post("UNSUBSCRIBE", { topic }),
      onStateChanged: () => {
        snapshotStore.notifyStateSubscriptions();
        this.syncTopicTimers();
      },
      touchInboundMessageActivity: () => this.probe.touchInboundMessageActivity(),
      onListenerTopicCountChanged: () => {
        this.syncIdleDisconnectTimer();
        this.syncTopicTimers();
      },
    });
    this.snapshotStore = snapshotStore = new SocketSnapshotStore({
      getConnectionStatus: () => this.connectionStatusStore.get(),
      buildTopicReadinessMap: () => this.subscriptions.buildTopicReadinessMap(),
    });
    this.probe = new SocketProbe({
      getRuntimeMode: () => this.connection.getRuntimeMode(),
      hasRuntime: () => this.connection.hasRuntime(),
      invokePingCommand: () => this.bridge.invoke("PING"),
      getConnectionStatus: () => this.connectionStatusStore.get(),
      updateConnectionStatus: (status) => this.connectionStatusStore.update(status),
      getLastConnectConfig: () => this.connection.getLastConnectConfig(),
      getListenerTopicSize: () => this.subscriptions.getListenerTopicSize(),
      getMessageInactivityProbeMs: () => this.managerOptions.messageInactivityProbeMs,
    });
    this.connection = new SocketConnectionLifecycle({
      managerOptions: this.managerOptions,
      invokeCommand: (command, payload) => this.bridge.invoke(command, payload),
      postDisconnect: (forceLogout) => this.bridge.invoke("DISCONNECT", forceLogout ? { forceLogout: true } : undefined).then(() => undefined),
      rejectAllPendingRpc: (error) => this.bridge.rejectAll(error),
      getPendingRpcSize: () => this.bridge.pending.size(),
      getConnectionStatus: () => this.connectionStatusStore.get(),
      setConnectionStatusSilently: (status) =>
        this.connectionStatusStore.setSilently(status),
      updateConnectionStatus: (status) => this.connectionStatusStore.update(status),
      subscriptions: this.subscriptions,
      probe: this.probe,
      topicBufferClear: () => this.topicBuffer.clear(),
      onStateChanged: () => {
        this.snapshotStore.notifyStateSubscriptions();
        this.syncTopicTimers();
      },
      onRuntimeReady: (runtime) => this.attachRuntimeHandler(runtime),
    });
    this.pushHandler = new SocketPushHandler({
      subscriptions: this.subscriptions,
      getConnectionStatus: () => this.connectionStatusStore.get(),
      updateConnectionStatus: (status) => this.connectionStatusStore.update(status),
      touchConnectedActivity: () => this.probe.touchConnectedActivity(),
      markProbeHealthyNow: () => this.probe.markProbeHealthyNow(),
      invalidateTransportProbeCache: () => this.probe.invalidateTransportProbeCache(),
      onTransportRecoveryRequired: (signal) =>
        this.notifyTransportFailure(signal),
      onStateChanged: () => {
        this.snapshotStore.notifyStateSubscriptions();
        this.syncTopicTimers();
      },
    });
    this.bridge = createSocketBridge({
      dispatch: (envelope) => {
        const runtime = this.connection.getRuntime();
        if (!runtime) {
          throw new Error("Socket runtime is not initialized");
        }
        return runtime.dispatch(envelope);
      },
      onPush: (response) => {
        this.pushHandler.handlePush(response);
      },
      commandTimeoutMs: options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS,
    });
  }

  getRuntimeMode(): SocketRuntime["mode"] | null { return this.connection.getRuntimeMode(); }
  setTransportFailureHandler(handler: ((error: unknown) => void) | null): void { this.transportFailureHandler = handler; }

  private notifyTransportFailure(error: unknown): void {
    this.transportFailureHandler?.(error);
  }

  private handleTransportFailure(error: unknown): void {
    if (this.connectionStatusStore.get().isConnected) {
      this.connectionStatusStore.update({
        phase: "disconnected",
        isConnected: false,
      });
    }
    this.probe.invalidateTransportProbeCache();
    this.notifyTransportFailure(error);
  }

  getMessageInactivityMs(): number | null { return this.probe.getMessageInactivityMs(); }

  shouldProbeForMessageInactivity(thresholdMs?: number): boolean {
    return thresholdMs === undefined
      ? this.probe.shouldProbeForMessageInactivity()
      : this.probe.shouldProbeForMessageInactivity(thresholdMs);
  }

  async checkConnectionState(timeoutMs?: number, pingTimeouts?: readonly number[]): Promise<SocketConnectionStateCheck> {
    return this.probe.checkConnectionState(timeoutMs, pingTimeouts);
  }

  async probeWorkerAlive(timeoutMs?: number): Promise<boolean> {
    return this.probe.probeWorkerAlive(timeoutMs);
  }

  async probeConnectionAlive(timeoutMs?: number): Promise<boolean> {
    return this.probe.probeConnectionAlive(timeoutMs);
  }

  async ensureWorkerAlive(timeoutMs?: number): Promise<void> {
    const version = this.recoveryVersion;
    const alive = await this.probeWorkerAlive(timeoutMs);
    if (alive || version !== this.recoveryVersion) {
      return;
    }
    this.connection.recreateRuntime();
  }

  async connect(config: SocketConfig, options: { skipConnectedProbe?: boolean } = {}): Promise<void> {
    return this.connection.connect(config, options);
  }

  async ensureConnected(config?: SocketConfig): Promise<void> {
    return this.connection.ensureConnected(config);
  }

  async retryConnection(): Promise<void> {
    const config = this.connection.getLastConnectConfig();
    if (!config) return;

    const task = this.forceRecreateRuntime(config);
    const version = this.recoveryVersion;
    const reportFailure = () => {
      if (version === this.recoveryVersion) this.markRecoveryFailed();
    };
    const timer = setTimeout(reportFailure, 10_000);
    try {
      await task;
    } catch (error) {
      reportFailure();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  markRecoveryFailed(reason = "worker-recovery-timeout"): void {
    if (reason === "socket-subscription-recovery-failed" || !this.connectionStatusStore.get().isConnected) {
      this.connectionStatusStore.update({
        phase: "failed",
        isConnected: false,
        error: reason,
      });
    }
  }

  async forceReconnect(config: SocketConfig): Promise<void> {
    return this.connection.forceReconnect(config);
  }

  async recoverConnection(
    config?: SocketConfig,
    attempts = 2
  ): Promise<void> {
    const resolved = config ?? this.connection.getLastConnectConfig();
    if (!resolved) {
      return;
    }
    if (this.recoveryPromise) {
      return this.recoveryPromise;
    }

    const controller = new AbortController();
    this.recoveryController = controller;
    this.subscriptions.cancelRequests();
    this.subscriptions.invalidateReadyTopics();
    const task = runSubscriptionRecovery({
      attempts,
      signal: controller.signal,
      attempt: () => {
        const token = ++this.recoveryToken;
        return this.connection.replaceConnection(resolved, () => token === this.recoveryToken);
      },
    }).catch((error: unknown) => {
      if (this.recoveryController !== controller) throw error;
      this.recoveryToken += 1;
      this.bridge.rejectAll(error);
      this.connectionStatusStore.update({
        phase: "failed",
        isConnected: false,
        error: "socket-subscription-recovery-failed",
        recoveryFailure: {
          stage: "reconnect",
          cause: error instanceof Error && /timed out|timeout/i.test(error.message) ? "timeout" : "rejected",
          attempts,
        },
      });
      throw error;
    });

    // 연결이 정상화되면 구독 실패 때문에 전체 연결을 다시 교체하지 않는다.
    this.recoveryPromise = task.then(async () => {
      if (controller.signal.aborted) throw new Error("socket recovery cancelled");
      await this.subscriptions.resyncTopics(this.subscriptions.getActiveTopics());
      if (controller.signal.aborted) throw new Error("socket recovery cancelled");
    }).finally(() => {
      if (this.recoveryController === controller) {
        this.recoveryController = null;
        this.recoveryPromise = null;
      }
    });
    return this.recoveryPromise;
  }

  async forceRecreateRuntime(config: SocketConfig): Promise<void> {
    this.recoveryVersion += 1;
    this.recoveryToken += 1;
    this.recoveryController?.abort();
    this.recoveryController = null;
    this.recoveryPromise = null;
    this.connection.recreateRuntime(config);
    return this.recoverConnection(config);
  }

  async subscribe(topic: string, callback: (data: unknown) => void): Promise<SocketListener> {
    return this.subscriptions.subscribe(topic, callback);
  }

  async resyncTopics(topics: readonly string[]): Promise<void> {
    if (!this.getConnectionStatus()) return;
    return this.subscriptions.resyncTopics(topics.filter((topic) => this.getTopicStatus(topic) === "error"));
  }

  async publish(topic: string, message: unknown): Promise<void> {
    return this.probe.publishWithGuard(
      this.bridge.invoke("SEND_MESSAGE", { topic, message }),
      DEFAULT_PUBLISH_COMMAND_TIMEOUT_MS,
      "SEND_MESSAGE",
      (error) => this.handleTransportFailure(error)
    );
  }

  sendMessage(topic: string, message: unknown): void {
    void this.publish(topic, message).catch((publishError) => {
      console.error("Socket publish failed", publishError);
    });
  }

  async disconnect(forceLogout = false, fallbackConfig?: SocketConfig): Promise<void> {
    this.recoveryVersion += 1;
    this.recoveryToken += 1;
    this.recoveryController?.abort();
    this.recoveryController = null;
    this.recoveryPromise = null;
    this.clearIdleDisconnectTimer();
    this.subscriptions.cancelRequests();
    this.clearTopicTimers();
    await this.connection.disconnect(forceLogout, fallbackConfig);
  }

  private clearTopicTimers(): void {
    this.topicTimers.forEach(({ timer }) => clearTimeout(timer));
    this.topicTimers.clear();
    this.topicRetryDelays.clear();
  }

  private syncTopicTimers(): void {
    if (!this.getConnectionStatus()) {
      this.clearTopicTimers();
      return;
    }

    const active = new Set(this.subscriptions.getActiveTopics());
    for (const [topic, entry] of this.topicTimers) {
      if (active.has(topic) && this.getTopicStatus(topic) === entry.status) continue;
      clearTimeout(entry.timer);
      this.topicTimers.delete(topic);
    }
    for (const topic of this.topicRetryDelays.keys()) {
      if (!active.has(topic) || this.getTopicStatus(topic) === "subscribed") {
        this.topicRetryDelays.delete(topic);
      }
    }
    for (const topic of active) {
      const status = this.getTopicStatus(topic);
      if (this.topicTimers.has(topic) || (status !== "pending" && status !== "error")) continue;

      const delay = status === "pending"
        ? SUBSCRIPTION_RECEIPT_TIMEOUT_MS
        : this.topicRetryDelays.get(topic) ?? SUBSCRIPTION_RECEIPT_TIMEOUT_MS;
      const timer = setTimeout(() => this.onTopicTimeout(topic, status, delay), delay);
      this.topicTimers.set(topic, { timer, status });
    }
  }

  private onTopicTimeout(topic: string, status: "pending" | "error", delay: number): void {
    this.topicTimers.delete(topic);
    if (!this.getConnectionStatus() || !this.subscriptions.getTopicListenerCount(topic)) return;
    if (this.getTopicStatus(topic) !== status) return;

    if (status === "pending") {
      this.subscriptions.markTopicError(topic, "Subscription receipt timed out");
      this.snapshotStore.notifyStateSubscriptions();
      this.syncTopicTimers();
      return;
    }

    this.topicRetryDelays.set(topic, Math.min(delay * 2, MAX_TOPIC_RETRY_DELAY_MS));
    void this.resyncTopics([topic]);
  }

  private syncIdleDisconnectTimer(): void {
    if (this.subscriptions.getListenerTopicSize() > 0) {
      this.clearIdleDisconnectTimer();
      return;
    }

    const idleDisconnectMs =
      this.managerOptions.idleDisconnectMs ?? DEFAULT_IDLE_DISCONNECT_MS;
    if (idleDisconnectMs === 0 || this.idleDisconnectTimer) {
      return;
    }

    this.idleDisconnectTimer = setTimeout(() => {
      this.idleDisconnectTimer = null;
      if (this.subscriptions.getListenerTopicSize() === 0) {
        void this.disconnect();
      }
    }, idleDisconnectMs);
  }

  private clearIdleDisconnectTimer(): void {
    if (!this.idleDisconnectTimer) {
      return;
    }
    clearTimeout(this.idleDisconnectTimer);
    this.idleDisconnectTimer = null;
  }

  getConnectionStatus(): boolean {
    return this.connectionStatusStore.get().isConnected;
  }

  getTopicStatus(topic: string): SubscriptionStatus { return this.subscriptions.getTopicStatus(topic); }
  getTopicError(topic: string): string | undefined { return this.subscriptions.getTopicError(topic); }
  storeSubscribe = (listener: () => void) => this.snapshotStore.storeSubscribe(listener);

  getSnapshot(): { connection: SocketConnectionStatus; isConnected: boolean; topicReadiness: ReadonlyMap<string, TopicReadinessEntry> } {
    return this.snapshotStore.getSnapshot();
  }

  private attachRuntimeHandler(runtime: SocketRuntime | null): void {
    this.pushHandler.resetTransportGeneration();
    runtime?.setMessageHandler((response) => {
      if (this.connection.getRuntime() !== runtime) return;
      this.bridge.handleResponse(response);
    });
  }
}
