import { mutationOptions } from "@tanstack/react-query";

import { lightningQueryInternal } from "./lightning-query-internal";
import {
  deleteLightningMeeting,
  exitLightningMeeting,
  joinLightningMeeting,
} from "../api/client";

const root = lightningQueryInternal.all();

export const lightningMutationOptions = {
  joinMeeting: (expectedAccount: string) =>
    mutationOptions({
      mutationKey: [...root, "joinMeeting"],
      mutationFn: (variables: Parameters<typeof joinLightningMeeting>[0]) =>
        joinLightningMeeting(variables, expectedAccount),
    }),

  exitMeeting: () =>
    mutationOptions({
      mutationKey: [...root, "exitMeeting"],
      mutationFn: (variables: Parameters<typeof exitLightningMeeting>[0]) =>
        exitLightningMeeting(variables),
    }),

  deleteMeeting: () =>
    mutationOptions({
      mutationKey: [...root, "deleteMeeting"],
      mutationFn: (variables: Parameters<typeof deleteLightningMeeting>[0]) =>
        deleteLightningMeeting(variables),
    }),
};
