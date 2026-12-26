"use client";

import { useCallback, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { boardQueries } from "@/features/board";

import { recordNativeBoardChange } from "@/shared/lib/native-app-info";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";

import { leaveAfterPostSave } from "./leaveAfterPostSave";
import type { UpdatePostParams } from "../../api/client";
import { postMutationOptions, postQueries } from "../../queries";
import type { PostEditorSubmitUploadUi } from "../../types/post-editor-submit.types";

export type SubmitUpdatePostArgs = Pick<
  UpdatePostParams,
  "postId" | "formData"
> & {
  hasImageUpload: boolean;
};

export function useUpdatePostEditorAction({
  reset,
  onBeforeLeave,
}: {
  reset: () => void;
  onBeforeLeave?: () => () => void;
}) {
  const router = useScreenRouter({ notifyFailure: false });
  const queryClient = useQueryClient();

  const [submitUploadUi, setSubmitUploadUi] = useState<PostEditorSubmitUploadUi>(
    {
      phase: "idle",
    }
  );

  const { mutateAsync: updatePost, isPending: isSubmittingPostUpdate } =
    useMutation({
      ...postMutationOptions.update(),
      onSuccess: async ({ postId }) => {
        if (await recordNativeBoardChange({ kind: "updated", postId })) return;
        await queryClient.invalidateQueries({
          queryKey: postQueries.lists(),
        });
        await queryClient.invalidateQueries({
          queryKey: boardQueries.all(),
        });
        await queryClient.invalidateQueries({
          queryKey: postQueries.detailKey(postId),
          refetchType: "none",
        });
      },
    });

  const submitPostUpdate = useCallback(
    async ({
      postId,
      formData,
      hasImageUpload,
    }: SubmitUpdatePostArgs) => {
      setSubmitUploadUi({
        phase: hasImageUpload ? "uploading" : "idle",
      });

      try {
        await updatePost({ postId, formData });

        reset();
        await leaveAfterPostSave(() => router.back(), onBeforeLeave);
      } catch {
        alert("게시물 수정에 실패했습니다.");
      } finally {
        setSubmitUploadUi({ phase: "idle" });
      }
    },
    [onBeforeLeave, reset, router, updatePost]
  );

  return {
    submitPostUpdate,
    isSubmittingPostUpdate,
    submitUploadUi,
    setSubmitUploadUi,
  };
}
