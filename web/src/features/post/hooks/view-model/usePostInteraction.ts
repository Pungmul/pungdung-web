"use client";

import { useCallback, useEffect } from "react";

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
  const { mutateAsync, isPending, isError } = useMutation(postMutationOptions.view());

  const recordView = useCallback(() =>
    mutateAsync(postId, {
      onSuccess: (result) => client.setQueryData(postQueries.interactionKey(postId), result),
    }).catch(() => undefined), [client, mutateAsync, postId]);

  useEffect(() => {
    if (!enabled) return;
    // 실제 표시 전에 취소된 이동과 Strict Mode의 첫 마운트는 집계하지 않는다.
    const frame = requestAnimationFrame(() => {
      void recordView();
    });
    return () => cancelAnimationFrame(frame);
  }, [enabled, recordView]);

  return { interaction: enabled ? data : undefined, isError, isPending, recordView };
}
