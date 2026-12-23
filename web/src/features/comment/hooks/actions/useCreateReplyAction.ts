"use client";

import { useMutation } from "@tanstack/react-query";

import { postQueries } from "@/features/post";

import { useRefreshBoardChange } from "@/shared/hooks/useRefreshBoardChange";
import { Toast } from "@/shared/store";

import type { CreateReplyParams } from "../../api/client";
import { commentMutationOptions, commentQueries } from "../../queries";

export function useCreateReplyAction() {
  const refreshBoardChange = useRefreshBoardChange();

  return useMutation({
    ...commentMutationOptions.createReply(),
    onSuccess: (_data, variables: CreateReplyParams) => {
      refreshBoardChange({ kind: "comment", postId: variables.postId }, [
        commentQueries.listKey(variables.postId),
        postQueries.detailKey(variables.postId),
      ]);
    },
    onError: (error: Error) => {
      Toast.show({
        message: "대댓글 작성에 실패했습니다.\n" + error.message,
        type: "error",
      });
    },
  });
}
