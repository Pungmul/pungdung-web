import { clientApiRequest } from "@/core/api/client";

import { postInteractionSchema } from "./dto.schema";
import type { PostInteraction } from "../../types/post-article-detail.types";

export function recordPostView(postId: number): Promise<PostInteraction> {
  return clientApiRequest({
    url: `/api/posts/${postId}/view`,
    method: "POST",
    responseSchema: postInteractionSchema.refine((data) => data.postId === postId),
  });
}
