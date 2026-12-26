"use client";

import { useSocketSubscription } from "@pungdung/worker-socket-bridge/react";

import { useLightningSocketSnapshot } from "./useLightningSocketSnapshot";
import { useSyncParticipationStatusFromSocketList } from "./useSyncParticipationStatusFromSocketList";

export const useWholeLightningSocket = () => {
  const syncParticipationStatus = useSyncParticipationStatusFromSocketList();
  const { onSnapshotMessage } = useLightningSocketSnapshot({
    scope: "whole",
    syncParticipationStatus,
  });

  const topic = "/sub/lightning-meeting/search";
  useSocketSubscription({
    topic,
    onMessage: onSnapshotMessage,
  });
  return topic;
};
