"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import { boardQueries } from "@/features/board";
import { PostBox } from "@/features/post";

import { WebViewLink } from "@/shared/components/ResponsiveLink";

export function HomeHotPostList() {
  const { data } = useInfiniteQuery({
    ...boardQueries.hotPostList(),
    throwOnError: true,
  });
  const hotPosts = data?.pages[0]?.list;

  const firstThumbnailIndex =
    hotPosts?.findIndex((post) => post.thumbnail) ?? -1;

  return (
    <div className="overflow-hidden rounded-[4px] shadow-up-sm min-h-[560px]">
      {hotPosts && hotPosts.length > 0 ? (
        <ul className="flex flex-col list-none">
          {hotPosts.map((post, index) => (
            <PostBox
              key={"main-hot-post-" + post.postId}
              post={post}
              thumbnailPriority={
                Boolean(post.thumbnail) && index === firstThumbnailIndex
              }
            />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center justify-center h-[560px] gap-3">
          <div className="text-grey-600 font-semibold text-[18px] md:text-[21px]">
            지금 뜨는 인기글이 없습니다.
          </div>
          <WebViewLink
            className="flex flex-row items-center gap-[2px] cursor-pointer"
            href="/board/main"
          >
            <div className="text-grey-400">새로운 글 작성하기</div>
          </WebViewLink>
        </div>
      )}
    </div>
  );
}
