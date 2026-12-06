import { clientApiRequest } from "@/core/api/client";

import { chatMutationVoidResponseSchema } from "./dto.schema";

export const sendTextMessage = (
  roomId: string,
  message: { content: string; clientId: string },
  signal?: AbortSignal
): Promise<void> => {
  return clientApiRequest({
    url: `/api/chats/${roomId}/text`,
    method: "POST",
    body: message,
    ...(signal ? { signal } : {}),
    responseSchema: chatMutationVoidResponseSchema,
  });
};
