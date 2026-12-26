"use client";

import { HandThumbUpIcon as HandThumbUpIconOutline } from "@heroicons/react/24/outline";
import { HandThumbUpIcon as HandThumbUpIconSolid } from "@heroicons/react/24/solid";

import { useLoginRequiredConfirmAction } from "@/features/auth";

import { useLikePostAction } from "../../hooks/actions";

export function PostLikeButton({
  postId,
  isLiked,
  likedNum,
  isGuest = false,
  disabled = false,
}: {
  postId: number;
  isLiked: boolean;
  likedNum: number;
  isGuest?: boolean;
  disabled?: boolean;
}) {
  const { mutate, isPending } = useLikePostAction();
  const { requestLogin } = useLoginRequiredConfirmAction();

  return (
    <button
      type="button"
      aria-label={`게시글 추천 ${likedNum}`}
      aria-pressed={isLiked}
      className="flex items-center flex-row"
      disabled={disabled || isPending}
      onClick={() => isGuest ? requestLogin() : mutate(postId)}
    >
      <span className="flex size-7 p-1 items-center justify-center" aria-hidden>
        {isLiked ? (
          <HandThumbUpIconSolid className="size-full text-[#FF7B7B]" />
        ) : (
          <HandThumbUpIconOutline className="size-full text-[#FF7B7B]" />
        )}
      </span>
      <span
        className={`text-red-300 leading-6 ${
          likedNum > 0 ? "text-[13px]" : "text-[11px]"
        }`}
      >
        {likedNum > 0 ? likedNum : "추천"}
      </span>
    </button>
  );
}
