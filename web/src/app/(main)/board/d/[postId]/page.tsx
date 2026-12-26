import { Suspense } from "react";
import { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { hasAuthSessionCookie } from "@/features/auth";
import { PostDetailComponent } from "@/features/post";

import Loading from "./loading";

import { loadPostContent } from "@/features/post/api/server/load-post-content";

export const metadata: Metadata = {
  title: "풍덩 | 게시글 상세",
};

export default async function Page({
  params,
}: {
  params: Promise<{ postId?: string | number }>;
}) {
  const { postId } = await params;
  const cookieStore = await cookies();

  const id = Number(postId);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();

  const isGuest = !hasAuthSessionCookie(
    cookieStore.get("accessToken")?.value,
    cookieStore.get("refreshToken")?.value
  );
  return (
    <div className="relative w-full h-full flex-grow bg-grey-100">
      <Suspense key={id} fallback={<Loading />}>
        <PostDetail postId={id} isGuest={isGuest} />
      </Suspense>
    </div>
  );
}

async function PostDetail({
  postId, isGuest,
}: {
  postId: number;
  isGuest: boolean;
}) {
  const result = await loadPostContent(postId);
  if (isGuest && result.kind === "legacy") {
    const query = (await headers()).get("x-post-login-query");
    redirect(`/login${query ?? ""}`);
  }
  return <PostDetailComponent postId={postId} isGuest={isGuest} result={result} />;
}
