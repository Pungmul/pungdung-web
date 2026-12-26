"use client";

import { useEffect } from "react";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { postMutationOptions, postQueries } from "../../queries";
import type { PostInteraction } from "../../types/post-article-detail.types";

export function usePostInteraction(postId: number, enabled: boolean) {
  const client = useQueryClient();
  const { data } = useQuery<PostInteraction>({
    queryKey: postQueries.interactionKey(postId),
    queryFn: skipToken,
    gcTime: 0,
  });
  const { mutate, isSuccess, isError } = useMutation(postMutationOptions.view());

  useEffect(() => {
    if (!enabled) return;
    // 실제 표시 전에 취소된 이동과 Strict Mode의 첫 마운트는 집계하지 않는다.
    const frame = requestAnimationFrame(() => {
      mutate(postId, {
        onSuccess: (result) => client.setQueryData(postQueries.interactionKey(postId), result),
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [client, enabled, mutate, postId]);

  return { interaction: isSuccess ? data : undefined, isError };
}
