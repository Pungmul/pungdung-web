"use client";

import { useEffect } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ClientApiError } from "@/core/api/client";

import { commentQueries } from "@/features/comment";

import { postQueries } from "../../queries";
import type { PostInteraction } from "../../types/post-article-detail.types";

export function usePostComments({
  postId, enabled, isPublic, commentNum,
}: {
  postId: number;
  enabled: boolean;
  isPublic: boolean;
  commentNum: number | undefined;
}) {
  const client = useQueryClient();
  const query = useQuery({ ...commentQueries.list(postId), enabled });

  // 서버의 평면 목록에는 답글과 숨김·삭제 항목도 포함된다.
  const count = enabled && query.isSuccess && query.isFetchedAfterMount
    ? query.data.length
    : undefined;

  useEffect(() => {
    if (count === undefined || commentNum === undefined || count === commentNum) return;
    const key = isPublic ? postQueries.interactionKey(postId) : postQueries.detailKey(postId);
    client.setQueryData<PostInteraction | null>(key, (previous) =>
      previous ? { ...previous, commentNum: count } : previous
    );
  }, [client, postId, isPublic, count, commentNum]);

  const accessLost = query.error instanceof ClientApiError &&
    [401, 403, 404].includes(query.error.status);
  return {
    data: accessLost ? undefined : query.data,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
