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

    const reportFailure = () => {
      const { connection, topicReadiness } = socket.getSnapshot();
      const { phase, error, recoveryFailure } = connection;
      const subscriptionFailed = error === "socket-subscription-recovery-failed";
      if (phase !== "failed" || (!subscriptionFailed && error !== "worker-recovery-timeout")) {
        reported = false;
        return;
      }
      if (reported) return;
      reported = true;

      const component = subscriptionFailed ? "subscription-recovery" : "worker-recovery";
      Sentry.withScope((scope) => {
        scope.setLevel("error");
        scope.setTag("report_class", "failure");
        scope.setTag("feature", "socket");
        scope.setTag("component", component);
        scope.setTag("socket_runtime_current", socket.getRuntimeMode() ?? "unknown");
        scope.setFingerprint(["socket", `${component}-failed`]);
        if (recoveryFailure) {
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
