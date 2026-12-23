"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useRefreshBoardChange } from "@/shared/hooks/useRefreshBoardChange";

import { postMutationOptions, postQueries } from "../../queries";
import { updatePostDetailLike } from "../../services";
import type { PostArticleDetail } from "../../types";

export function useLikePostAction() {
  const queryClient = useQueryClient();
  const refreshBoardChange = useRefreshBoardChange();

  return useMutation({
    ...postMutationOptions.like(),
    onSuccess: (data, postId) => {
      queryClient.setQueryData(
        postQueries.detailKey(postId),
        (oldData: PostArticleDetail | null | undefined) =>
          updatePostDetailLike(oldData, data)
      );
      refreshBoardChange({ kind: "liked", postId }, [postQueries.lists()]);
    },
  });
}
