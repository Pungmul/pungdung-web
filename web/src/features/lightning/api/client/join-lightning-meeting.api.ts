import { ACCOUNT_HEADER } from "@/core/api/account-context";
import { clientApiRequest } from "@/core/api/client";

import {
  type JoinLightningMeetingRequest,
  joinLightningMeetingRequestSchema,
  voidResponseSchema,
} from "./dto.schema";

export const joinLightningMeeting = async (
  { meetingId }: JoinLightningMeetingRequest,
  expectedAccount: string
) =>
  clientApiRequest({
    url: "/api/lightning/join",
    method: "POST",
    headers: { [ACCOUNT_HEADER]: expectedAccount },
    body: { meetingId },
    requestBodySchema: joinLightningMeetingRequestSchema,
    responseSchema: voidResponseSchema,
  });
