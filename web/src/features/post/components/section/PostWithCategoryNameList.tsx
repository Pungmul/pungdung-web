"use client";
import type { ReactNode } from "react";

import { ListEmptyView } from "@/shared/components";

import { PostListLoadMore } from "./PostListLoadMore";
import type { PostSummaryWithCategory } from "../../types";
import { PostBoxSkeleton } from "../ui/PostBoxSkeleton";
import { PostBoxWithCategory } from "../ui/PostBoxWithCategory";

interface PostWithCategoryNameListProps {
  posts: PostSummaryWithCategory[];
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

export function PostWithCategoryNameList({
  posts,
  isLoading,
  hasNextPage,
  pageCount,
  isLoadMoreError,
  onLoadMore,
  ListEmptyComponent = defaultListEmpty,
}: PostWithCategoryNameListProps) {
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
          <PostBoxWithCategory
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
