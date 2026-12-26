"use client";

import { useMutation } from "@tanstack/react-query";

import { useRefreshBoardChange } from "@/shared/hooks/useRefreshBoardChange";
import { Toast } from "@/shared/store";

import type { CreateCommentParams } from "../../api/client";
import { commentMutationOptions, commentQueries } from "../../queries";

export function useCreateCommentAction() {
  const refreshBoardChange = useRefreshBoardChange();

  return useMutation({
    ...commentMutationOptions.create(),
    onSuccess: (_data, variables: CreateCommentParams) => {
      refreshBoardChange({ kind: "comment", postId: variables.postId }, [
        commentQueries.listKey(variables.postId),
      ]);
    },
    onError: (error: Error) => {
      Toast.show({
        message: "댓글 작성에 실패했습니다.\n" + error.message,
        type: "error",
      });
    },
  });
}
