import { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { Suspense } from "@suspensive/react";

import { hasAuthSessionCookie } from "@/features/auth";
import { PostDetailComponent } from "@/features/post";

import Loading from "./loading";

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

  if (!postId) {
    return notFound();
  }

  return (
    <div className="relative w-full h-full flex-grow bg-grey-100">
      <Suspense clientOnly fallback={<Loading />}>
        <PostDetailComponent
          postId={Number(postId)}
          isGuest={
            !hasAuthSessionCookie(
              cookieStore.get("accessToken")?.value,
              cookieStore.get("refreshToken")?.value
            )
          }
        />
      </Suspense>
    </div>
  );
}
