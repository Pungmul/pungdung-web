"use client";

import { useEffect } from "react";

import { useSocketManager } from "@pungdung/worker-socket-bridge/react";
import * as Sentry from "@sentry/nextjs";

import { collectDeviceExtras } from "../report-app-error/report-app-error-device";

function topicKind(topic: string) {
  if (topic === "/sub/lightning-meeting/search") return "lightning-all";
  if (topic.startsWith("/sub/lightning-meeting/search/")) return "lightning-school";
  return topic.match(/^\/sub\/chat\/(message|read|alarm|notification)\//)?.[1] ?? "other";
}

export function useReportSocketRecoveryFailure() {
  const socket = useSocketManager();

  useEffect(() => {
    let reported = false;
    const reportedTopics = new Set<string>();

    const reportFailure = () => {
      const { connection, topicReadiness } = socket.getSnapshot();
      const { phase, error, recoveryFailure } = connection;
      for (const topic of reportedTopics) {
        const status = topicReadiness.get(topic)?.status;
        if (!status || status === "subscribed") reportedTopics.delete(topic);
      }
      const failedTopics = Array.from(topicReadiness).filter(([topic, entry]) =>
        connection.isConnected && entry.status === "error" && !reportedTopics.has(topic)
      );
      const subscriptionFailed = error === "socket-subscription-recovery-failed" || failedTopics.length > 0;
      const connectionFailed = phase === "failed" && (subscriptionFailed || error === "worker-recovery-timeout");
      if (!connectionFailed) reported = false;
      if (!failedTopics.length && (!connectionFailed || reported)) return;
      reported = connectionFailed;
      failedTopics.forEach(([topic]) => reportedTopics.add(topic));

      const component = subscriptionFailed ? "subscription-recovery" : "worker-recovery";
      Sentry.withScope((scope) => {
        scope.setLevel("error");
        scope.setTag("report_class", "failure");
        scope.setTag("feature", "socket");
        scope.setTag("component", component);
        scope.setTag("socket_runtime_current", socket.getRuntimeMode() ?? "unknown");
        scope.setFingerprint(["socket", `${component}-failed`]);
        if (failedTopics.length) {
          const timeout = failedTopics.some(([, entry]) => /timed out|timeout/i.test(entry.error ?? ""));
          scope.setTag("recovery_stage", "subscribe");
          scope.setTag("recovery_cause", timeout ? "timeout" : "rejected");
        } else if (recoveryFailure) {
          scope.setTag("recovery_stage", recoveryFailure.stage);
          scope.setTag("recovery_cause", recoveryFailure.cause);
        }
        scope.setExtras({
          ...collectDeviceExtras(),
          recovery_attempts: recoveryFailure?.attempts,
          subscriptions: Array.from(topicReadiness, ([topic, { status }]) => ({
            kind: topicKind(topic),
            status,
          })),
        });
        Sentry.captureException(new Error(subscriptionFailed
          ? "Socket subscription recovery failed"
          : "Socket worker recovery failed"));
      });
    };

    const unsubscribe = socket.storeSubscribe(reportFailure);
    reportFailure();
    return () => {
      unsubscribe();
    };
  }, [socket]);
}
