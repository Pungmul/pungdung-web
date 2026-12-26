"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";

import { useIsMutating } from "@tanstack/react-query";

import {
  CommentComposer,
  CommentsList,
  CommentsThread,
  GuestCommentCta,
  useCommentsListComposerState,
} from "@/features/comment";

import { Header, LinkChipButton, ListEmptyView } from "@/shared/components";
import { PullToRefresh } from "@/shared/components/ui/PullToRefresh";
import { useBodyScrollLock, useViewportHeightVar } from "@/shared/hooks";
import { cn, useView } from "@/shared/lib";

import { PostLoadFailure } from "./PostLoadFailure";
import { usePostDetailPageViewModel } from "../../../hooks/view-model";
import { usePostComments } from "../../../hooks/view-model/usePostComments";
import { postMutationOptions } from "../../../queries";
import type { PostBody } from "../../../types/post-article-detail.types";
import { ReportPostModal } from "../../overlay/ReportPostModal";
import { PostContentSkeleton } from "../../ui/PostContentSkeleton";
import { PostContent } from "../PostContent";
import { PostMenu } from "../PostMenu";

export function PostDetailComponent({
  postId,
  content,
  isGuest,
}: {
  postId: number;
  content?: PostBody;
  isGuest: boolean;
}) {
  const router = useRouter();
  const view = useView();
  const useMobileKeyboardShell = view !== "desktop";

  const mainRef = useRef<HTMLDivElement>(null);
  const composerState = useCommentsListComposerState();

  useViewportHeightVar(mainRef, {
    syncHtml: useMobileKeyboardShell,
    postDetailLayout: useMobileKeyboardShell,
  });
  useBodyScrollLock(useMobileKeyboardShell);

  const {
    post, isLoading, boardName, interaction, actionError,
    isDeletedPostError, hasLoadError, retryPost, refreshPost, isFetchingPost, refreshFailed,
  } = usePostDetailPageViewModel(postId, content);
  const isLiking = useIsMutating({
    mutationKey: postMutationOptions.like().mutationKey,
    predicate: (mutation) => mutation.state.variables === postId,
  }) > 0;
  const menu = post && interaction && !isDeletedPostError
    ? <PostMenu post={post} isWriter={interaction.isWriter} isGuest={isGuest} />
    : undefined;
  const commentsEnabled = Boolean(post && !isDeletedPostError && !isGuest);
  const commentsQuery = usePostComments({
    postId,
    enabled: commentsEnabled,
    isPublic: Boolean(content),
    commentNum: interaction?.commentNum,
  });
  async function refreshDetail() {
    if (content) router.refresh();
    await Promise.all([refreshPost(), commentsEnabled && commentsQuery.refetch()]);
  }

  const comments = commentsQuery.data;
  const canUseComments = commentsEnabled && comments !== undefined;
  const guestCommentCta = post ? (
    <GuestCommentCta
      loginHref={`/login?next=${encodeURIComponent(`/board/d/${post.postId}`)}`}
    />
  ) : null;

  const postBody = (
    <>
      <div className="h-4" />
      {hasLoadError ? (
        <PostLoadFailure key={postId} onRetry={() => void retryPost()} />
      ) : (
        <PostDetailMainContent
          isLoading={isLoading}
          isDeletedPostError={isDeletedPostError}
        >
          {post && (
            <PostContent
              post={post}
              interaction={interaction}
              actionError={actionError}
              likeDisabled={isFetchingPost}
              fitMode="fit"
              isGuest={isGuest}
            />
          )}
        </PostDetailMainContent>
      )}
      <div className="h-4" />
    </>
  );

  const commentsSection = isGuest ? (
    guestCommentCta
  ) : canUseComments && post ? (
      useMobileKeyboardShell ? (
        <CommentsThread
          comments={comments}
          postId={post.postId}
          {...composerState}
        />
      ) : (
        <CommentsList comments={comments} postId={post.postId} isPostAuthor={Boolean(interaction?.isWriter)} />
      )
    ) : null;

  if (useMobileKeyboardShell) {
    return (
      <div
        id="post-detail-main"
        ref={mainRef}
        className={cn(
          "mx-auto flex w-full max-w-[768px] flex-col",
          "h-[var(--app-height,100dvh)] min-h-0 overflow-hidden"
        )}
      >
        <Header
          title={boardName || ""}
          className="z-30 shrink-0"
          rightBtn={menu}
        />

        <div
          ref={composerState.commentScrollRootRef}
          data-comment-scroll-root
          className="
            flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain
            [-webkit-overflow-scrolling:touch]
          "
        >
          <div className="flex min-h-full shrink-0 flex-col bg-grey-100">
            {post && !isDeletedPostError && (
              <PullToRefresh
                scrollRoot={composerState.commentScrollRootRef}
                onRefresh={refreshDetail}
                disabled={isLiking || isFetchingPost || commentsQuery.isFetching}
                failed={refreshFailed || (commentsEnabled && commentsQuery.isError)}
                label="게시글 새로고침"
              />
            )}
            {postBody}
            {commentsSection}
          </div>
        </div>

        {canUseComments && post && (
          <CommentComposer
            postId={post.postId}
            isPostAuthor={Boolean(interaction?.isWriter)}
            variant="anchored"
            {...composerState}
          />
        )}

        <ReportPostModal />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[768px] flex-col">
      <Header
        title={boardName || ""}
        className="z-30 shrink-0"
        rightBtn={menu}
      />
      <article className="flex flex-grow flex-col">
        <div className="flex flex-grow flex-col bg-grey-100">
          {postBody}
          {commentsSection}
        </div>
      </article>
      <ReportPostModal />
    </div>
  );
}

function PostDetailMainContent({
  isLoading,
  isDeletedPostError,
  children,
}: {
  isLoading: boolean;
  isDeletedPostError: boolean;
  children: React.ReactNode;
}) {
  if (isLoading) {
    return <PostContentSkeleton />;
  }
  if (isDeletedPostError) {
    return (
      <ListEmptyView
        message="삭제되었거나 볼 수 없는 게시글입니다."
        action={
          <LinkChipButton href="/board/main" filled>
            게시판으로
          </LinkChipButton>
        }
        className="min-h-[292px] bg-background"
      />
    );
  }
  return children;
}
