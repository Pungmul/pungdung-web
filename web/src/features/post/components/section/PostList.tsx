"use client";

import type { ReactNode } from "react";

import { ListEmptyView } from "@/shared/components";

import { PostListLoadMore } from "./PostListLoadMore";
import type { PostSummary } from "../../types";
import { PostBox } from "../ui/PostBox";
import { PostBoxSkeleton } from "../ui/PostBoxSkeleton";

interface PostListProps {
  posts: PostSummary[];
  isLoading: boolean;
  hasNextPage: boolean;
  pageCount: number;
  isLoadMoreError: boolean;
  onLoadMore: (() => void) | undefined;
  ListEmptyComponent?: ReactNode;
}

const defaultListEmpty = (
  <ListEmptyView message="아직 게시글이 없습니다" />
);

export function PostList({
  posts,
  isLoading,
  hasNextPage,
  pageCount,
  isLoadMoreError,
  onLoadMore,
  ListEmptyComponent = defaultListEmpty,
}: PostListProps) {
  if (!isLoading && posts.length === 0) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col">
        {ListEmptyComponent}
      </div>
    );
  }
  const firstThumbnailIndex = posts.findIndex((post) => post.thumbnail);

  return (
    <div className="flex flex-col w-full max-w-full">
      <ul className="flex flex-col list-none">
        {posts.map((post, index) => (
          <PostBox
            post={post}
            key={post.postId}
            thumbnailPriority={
              Boolean(post.thumbnail) && index === firstThumbnailIndex
            }
          />
        ))}
        {isLoading && <PostBoxSkeleton length={3} />}
        {hasNextPage && !isLoading && (
          <PostListLoadMore
            key={pageCount}
            isError={isLoadMoreError}
            onLoadMore={onLoadMore}
          />
        )}
      </ul>
    </div>
  );
}
