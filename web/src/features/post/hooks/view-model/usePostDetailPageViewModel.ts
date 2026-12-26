"use client";

import { useEffect, useMemo } from "react";

import { useQuery } from "@tanstack/react-query";

import { boardQueries } from "@/features/board";

import { usePostInteraction } from "./usePostInteraction";
import { isPostDeletedError } from "../../api/client";
import { postQueries } from "../../queries";
import type { PostBody } from "../../types/post-article-detail.types";

/** 모바일/공통 게시글 상세 페이지: 상세·보드명·문서 제목 파생 */
export function usePostDetailPageViewModel(postId: number, content?: PostBody) {
  const { data: detail, isLoading, isLoadingError, isRefetchError, isFetching, error, refetch } = useQuery({
    ...postQueries.detail(postId),
    enabled: !content,
  });
  const { interaction, isError, isPending, recordView } = usePostInteraction(postId, Boolean(content));
  const post = content ?? detail;
  const isDeletedPostError = !content && isPostDeletedError(error);

  const { data: boardList } = useQuery(boardQueries.list());

  const boardName = useMemo(
    () => boardList?.find((board) => board.id === post?.categoryId)?.name ?? "",
    [boardList, post?.categoryId]
  );

  useEffect(() => {
    if (isDeletedPostError) {
      document.title = "풍덩 | 삭제된 게시글";
      return;
    }
    if (!post) return;
    document.title = `풍덩 | ${post.title}`;
  }, [post, isDeletedPostError]);

  return {
    post,
    isLoading: !content && isLoading,
    boardName,
    interaction: content ? interaction : detail ?? undefined,
    actionError: Boolean(content && isError && !interaction),
    refreshPost: content ? recordView : refetch,
    isFetchingPost: content ? isPending : isFetching,
    refreshFailed: content ? isError && Boolean(interaction) : isRefetchError,
    isDeletedPostError,
    hasLoadError: !content && isLoadingError && !isDeletedPostError,
    retryPost: refetch,
  };
}
