"use client";

import { memo, useMemo, useState } from "react";

import { Suspense } from "@suspensive/react";

import { CommentOutline, EyeIcon } from "@/shared/components/Icons";
import { ImageViewer } from "@/shared/components/ui";

import { PostImageList } from "./PostImageList";
import { PostLikeButton } from "./PostLikeButton";
import type { PostBody, PostInteraction } from "../../types/post-article-detail.types";
import { PostActionSkeleton, PostCountSkeleton } from "../ui/PostContentSkeleton";

function PostContentImpl({
  post,
  interaction,
  actionError = false,
  likeDisabled = false,
  fitMode = "full",
  isGuest = false,
}: {
  post: PostBody;
  interaction: PostInteraction | undefined;
  actionError?: boolean;
  likeDisabled?: boolean;
  fitMode?: "fit" | "full";
  isGuest?: boolean;
}) {
  // ImageViewer: 열림 상태 + 선택 슬라이드
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  // ImageViewer용 이미지 목록(쿼리스트립 제거한 원본 URL)
  const overlayImages = useMemo(
    () =>
      (post?.imageList || []).map((image) => ({
        url: image.fullFilePath
          ? image.fullFilePath.split("?")[0]!
          : "/default-image.png",
        name: image.convertedFileName,
      })),
    [post?.imageList]
  );

  return (
    <div
      className={
        "flex flex-col w-full gap-4 md:py-6 py-5 bg-background " +
        (fitMode === "fit" ? "h-fit shrink-0" : "h-full min-h-[292px]")
      }
    >
      {!!post && (
        <div className="flex flex-col gap-2">
          <div className="px-6">
            <div className="font-semibold text-lg md:text-xl">
              {post.title.trim() ? post.title : "제목 없음"}
            </div>
          </div>

          <div className="flex flex-row justify-between items-start px-6">
            <div className="flex flex-row gap-2 items-center">
              <div className="text-grey-400 text-sm">
                {post.author}
              </div>

              <div className="text-grey-300 text-sm">
                {post.timeSincePostedText === "0분 전"
                  ? "방금"
                  : post.timeSincePostedText}
              </div>
            </div>
            <div className="flex items-center flex-row">
              <div className="flex justify-center items-center size-6 p-1">
                <EyeIcon className="size-full text-grey-500" />
              </div>
              <div className="text-grey-400 leading-6 text-[13px]">
                {interaction?.viewCount ?? (!actionError && <PostCountSkeleton />)}
              </div>
            </div>
          </div>
        </div>
      )}

      {post && (
        <div className="text-[14px] md:text-[15px] break-words w-full space-y-6 whitespace-pre-wrap px-6">
          {post.content}
        </div>
      )}

      {post?.imageList && post.imageList.length > 0 && (
        <PostImageList
          imageList={post.imageList}
          onImageClick={(index) => {
            setSelectedImageIndex(index);
            setIsOverlayOpen(true);
          }}
        />
      )}

      <ImageViewer
        isOpen={isOverlayOpen}
        images={overlayImages}
        initialIndex={selectedImageIndex}
        onClose={() => setIsOverlayOpen(false)}
      />

      <div className="px-6">
        <Suspense clientOnly fallback={<PostActionSkeleton />}>
          <PostActions
            interaction={interaction}
            isGuest={isGuest}
            isError={actionError}
            likeDisabled={likeDisabled}
          />
        </Suspense>
      </div>
    </div>
  );
}

function PostActions({
  interaction,
  isGuest,
  isError,
  likeDisabled,
}: {
  interaction: PostInteraction | undefined;
  isGuest: boolean;
  isError: boolean;
  likeDisabled: boolean;
}) {
  if (isError) {
    return (
      <p role="status" className="h-7 text-sm text-grey-500">
        추천과 댓글 수를 불러오지 못했어요.
      </p>
    );
  }
  if (!interaction) return <PostActionSkeleton />;

  return (
    <div className="flex items-center flex-row gap-2">
      <PostLikeButton
        disabled={likeDisabled}
        isLiked={interaction.isLiked}
        postId={interaction.postId}
        likedNum={interaction.likedNum}
        isGuest={isGuest}
      />
      <div className="flex items-center flex-row cursor-pointer">
        <div className="flex size-7 p-1 items-center justify-center">
          <CommentOutline className="size-full text-grey-400" />
        </div>
        <div className="text-grey-400 leading-6">
          {interaction.commentNum}
        </div>
      </div>
    </div>
  );
}

export const PostContent = memo(PostContentImpl);
