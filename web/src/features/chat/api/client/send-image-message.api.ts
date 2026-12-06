import { clientApiRequest } from "@/core/api/client";

import { chatMutationVoidResponseSchema } from "./dto.schema";

export const sendImageMessage = (
  roomId: string,
  formData: FormData,
  signal?: AbortSignal
): Promise<void> => {
  return clientApiRequest({
    url: `/api/chats/${roomId}/images`,
    method: "POST",
    body: formData,
    ...(signal ? { signal } : {}),
    responseSchema: chatMutationVoidResponseSchema,
  });
};
