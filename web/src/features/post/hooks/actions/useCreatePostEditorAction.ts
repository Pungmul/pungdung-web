"use client";

import { useCallback, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { boardQueries } from "@/features/board";

import { recordNativeBoardChange } from "@/shared/lib/native-app-info";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";

import { leaveAfterPostSave } from "./leaveAfterPostSave";
import type { CreatePostParams } from "../../api/client";
import { postMutationOptions, postQueries } from "../../queries";
import type { PostEditorSubmitUploadUi } from "../../types/post-editor-submit.types";

export type SubmitCreatePostArgs = Pick<
  CreatePostParams,
  "boardId" | "formData"
> & {
  hasImageUpload: boolean;
};

export function useCreatePostEditorAction({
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

  const { mutateAsync: createPost, isPending: isSubmittingPost } =
    useMutation({
      ...postMutationOptions.create(),
      onSuccess: async ({ postId }) => {
        if (await recordNativeBoardChange({ kind: "created", postId })) return;
        await queryClient.resetQueries({
          queryKey: postQueries.lists(),
          type: "all",
        });
        await queryClient.resetQueries({
          queryKey: boardQueries.all(),
          type: "all",
        });
        await queryClient.invalidateQueries({
          queryKey: postQueries.detailKey(postId),
        });
      },
    });

  const submitPost = useCallback(
    async ({
      boardId,
      formData,
      hasImageUpload,
    }: SubmitCreatePostArgs) => {
      setSubmitUploadUi({
        phase: hasImageUpload ? "uploading" : "idle",
      });

      try {
        const data = await createPost({ boardId, formData });

        reset();
        await leaveAfterPostSave(() => router.replace(`/board/d/${data.postId}`), onBeforeLeave);
      } catch {
        alert("게시물 작성에 실패했습니다.");
      } finally {
        setSubmitUploadUi({ phase: "idle" });
      }
    },
    [createPost, onBeforeLeave, reset, router]
  );

  return { submitPost, isSubmittingPost, submitUploadUi, setSubmitUploadUi };
}
