import { queryOptions } from "@tanstack/react-query";

import { lightningQueryInternal } from "./lightning-query-internal";
import {
  fetchLightningData,
  fetchLightningMeeting,
  fetchUserParticipationStatus,
} from "../api/client";

const root = lightningQueryInternal.all();

/**
 * Lightning queryOptions.
 * useQuery(lightningQueries.lightningData()), invalidateQueries(lightningQueries.all()) 등.
 */
export const lightningQueries = {
  /** invalidateQueries, removeQueries 시 번개 feature 쿼리 전체 */
  all: () => ({ queryKey: root } as const),

  lightningData: () =>
    queryOptions({
      queryKey: lightningQueryInternal.data(),
      queryFn: fetchLightningData,
      staleTime: 30 * 1000,
      refetchOnMount: "always",
    }),

  meeting: (meetingId: number) =>
    queryOptions({
      queryKey: lightningQueryInternal.meeting(meetingId),
      queryFn: () => fetchLightningMeeting(meetingId),
      enabled: Number.isInteger(meetingId) && meetingId > 0,
    }),

  participationStatus: () =>
    queryOptions({
      queryKey: lightningQueryInternal.status(),
      queryFn: fetchUserParticipationStatus,
      gcTime: 30 * 1000,
      staleTime: 10 * 1000,
      refetchOnMount: true,
    }),
};
