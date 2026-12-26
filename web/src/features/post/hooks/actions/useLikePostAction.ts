"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useRefreshBoardChange } from "@/shared/hooks/useRefreshBoardChange";
import { Toast } from "@/shared/store";

import { postMutationOptions, postQueries } from "../../queries";
import { updatePostDetailLike } from "../../services";
import type { PostLikeSnapshot } from "../../types";
import type { PostInteraction } from "../../types/post-article-detail.types";

export function useLikePostAction() {
  const client = useQueryClient();
  const refreshBoardChange = useRefreshBoardChange();

  const apply = (key: readonly unknown[], snapshot: PostLikeSnapshot) => {
    client.setQueryData<PostInteraction | null>(key, (current) =>
      updatePostDetailLike(current, snapshot)
    );
  };

  return useMutation({
    ...postMutationOptions.like(),
    retry: false,
    onMutate: (postId) => {
      const publicKey = postQueries.interactionKey(postId);
      const key = client.getQueryData(publicKey) ? publicKey : postQueries.detailKey(postId);
      const previous = client.getQueryData<PostInteraction>(key);
      if (!previous) return;

      const { isLiked, likedNum } = previous;
      apply(key, {
        postId,
        liked: !isLiked,
        likedNum: Math.max(0, likedNum + (isLiked ? -1 : 1)),
      });
      return { key, snapshot: { postId, liked: isLiked, likedNum } };
    },
    onSuccess: (data, postId, context) => {
      if (context) apply(context.key, data);
      refreshBoardChange({ kind: "liked", postId }, [postQueries.lists()]);
    },
    onError: (_error, _postId, context) => {
      if (context) apply(context.key, context.snapshot);
      Toast.show({ type: "error", message: "추천 변경에 실패했어요. 다시 시도해 주세요." });
    },
  });
}
