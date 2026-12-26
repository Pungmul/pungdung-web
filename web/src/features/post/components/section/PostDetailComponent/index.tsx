"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { PostDetailComponent as PostDetailComponentImpl } from "./PostDetailComponent";
import { PostDetailComponentErrorBoundary } from "./PostDetailComponentErrorBoundary";
import { PostLoadFailure } from "./PostLoadFailure";
import type { loadPostContent } from "../../../api/server/load-post-content";
import { postQueries } from "../../../queries";

export function PostDetailComponent({
  postId,
  isGuest,
  result,
}: {
  postId: number;
  isGuest: boolean;
  result: Awaited<ReturnType<typeof loadPostContent>>;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const isPublic = result.kind === "public";

  useEffect(() => {
    // 편집기에서 무효화한 상세 데이터가 있으면 뒤로가기 복원이 끝난 뒤 서버 본문을 갱신한다.
    const queryKey = postQueries.detailKey(postId);
    const detail = client.getQueryState(queryKey);
    if (!isPublic || !detail?.isInvalidated || !detail.data) return;
    client.removeQueries({ queryKey, exact: true });
    router.refresh();
  }, [client, isPublic, postId, router]);

  if (result.kind === "error") return <PostLoadFailure onRetry={() => router.refresh()} />;

  return (
    <PostDetailComponentErrorBoundary>
      <PostDetailComponentImpl
        key={postId}
        postId={postId}
        isGuest={isGuest}
        {...(result.kind === "public" && { content: result.content })}
      />
    </PostDetailComponentErrorBoundary>
  );
}
