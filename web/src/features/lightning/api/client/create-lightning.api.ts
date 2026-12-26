import { ACCOUNT_HEADER } from "@/core/api/account-context";
import { clientApiRequest } from "@/core/api/client";

import {
  type CreateLightningRequest,
  createLightningRequestSchema,
  createLightningResponseSchema,
} from "./dto.schema";

export const createLightning = (request: CreateLightningRequest, expectedAccount: string) =>
  clientApiRequest({
    url: "/api/lightning/create",
    method: "POST",
    headers: { [ACCOUNT_HEADER]: expectedAccount },
    body: request,
    requestBodySchema: createLightningRequestSchema,
    responseSchema: createLightningResponseSchema,
  });
