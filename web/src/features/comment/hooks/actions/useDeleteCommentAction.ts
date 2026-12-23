"use client";

import { useMutation } from "@tanstack/react-query";

import { postQueries } from "@/features/post";

import { useRefreshBoardChange } from "@/shared/hooks/useRefreshBoardChange";
import { Toast } from "@/shared/store";

import { commentMutationOptions, commentQueries } from "../../queries";

export interface DeleteCommentVariables {
  commentId: number;
  postId: number;
}

export function useDeleteCommentAction() {
  const refreshBoardChange = useRefreshBoardChange();

  return useMutation({
    ...commentMutationOptions.delete(),
    onSuccess: (_data, variables) => {
      refreshBoardChange({ kind: "comment", postId: variables.postId }, [
        commentQueries.listKey(variables.postId),
        postQueries.detailKey(variables.postId),
      ]);
      Toast.show({ message: "삭제되었습니다.", type: "success" });
    },
    onError: (error: Error) => {
      Toast.show({
        message: "삭제에 실패했습니다.\n" + error.message,
        type: "error",
      });
    },
  });
}
