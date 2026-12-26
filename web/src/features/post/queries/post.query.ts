import { queryOptions } from "@tanstack/react-query";

import { shouldRetryQuery } from "@/core/config/should-retry-query";

import { postRecovery, shouldRefetchPostsAutomatically } from "@/shared/lib/postRecovery";

import { fetchPostDetail, isPostDeletedError } from "../api/client";

const postKey = ["post"] as const;

export const postQueries = {
  all: () => postKey,
  lists: () => [...postQueries.all(), "list"] as const,
  list: (boardId?: number | null) =>
    boardId !== undefined && boardId !== null
      ? ([...postQueries.lists(), boardId] as const)
      : postQueries.lists(),
  interactionKey: (postId: number) => [...postQueries.all(), "interaction", postId] as const,
  details: () => [...postQueries.all(), "detail"] as const,
  detailKey: (postId?: number | null) =>
    postId !== undefined && postId !== null
      ? ([...postQueries.details(), postId] as const)
      : postQueries.details(),
  detail: (postId: number | null) =>
    queryOptions({
      queryKey: postQueries.detailKey(postId),
      queryFn: () => {
        if (!postId) {
          return null;
        }
        return fetchPostDetail(postId);
      },
      staleTime: 1000 * 5,
      retry: (failureCount, error) => {
        if (isPostDeletedError(error)) {
          return false;
        }
        return shouldRetryQuery(failureCount, error);
      },
      refetchOnMount: true,
      ...postRecovery,
      refetchOnWindowFocus: shouldRefetchPostsAutomatically,
    }),
  like: (postId: number) => [...postQueries.all(), "like", postId] as const,
};
