import { ACCOUNT_HEADER } from "@/core/api/account-context";
import { clientApiRequest } from "@/core/api/client";

import {
  UpdateUserLocationRequest,
  updateUserLocationRequestSchema,
  voidResponseSchema,
} from "./dto.schema";

export const updateUserLocation = async (
  payload: UpdateUserLocationRequest,
  signal: AbortSignal,
  expectedAccount: string
): Promise<void> =>
  clientApiRequest({
    url: "/api/location",
    method: "POST",
    headers: { [ACCOUNT_HEADER]: expectedAccount },
    body: payload,
    signal,
    requestBodySchema: updateUserLocationRequestSchema,
    responseSchema: voidResponseSchema,
  });
