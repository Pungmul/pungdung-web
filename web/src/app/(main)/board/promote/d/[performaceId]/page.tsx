import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { hasAuthSessionCookie } from "@/features/auth";

import PromotionDetailBoundary from "./_PromotionDetailBoundary";
import { PromotionDetailPage } from "./_PromotionDetailPage";

import { loadPromotionPreview } from "@/features/promotion/server";

type PageProps = {
  params: Promise<{ performaceId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { performaceId } = await params;
  const preview = await loadPromotionPreview(performaceId);
  const requestHeaders = await headers();
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const origin = `${protocol}://${requestHeaders.get("host")}`;
  const image = new URL(
    `/api/promotions/detail/${encodeURIComponent(performaceId)}/image`,
    origin
  );
  if (preview?.poster) image.searchParams.set("v", String(preview.poster.id));

  return {
    openGraph: {
      title: preview?.title ?? "풍덩 공연 홍보",
      description: "풍덩에서 같이 관람해요",
      images: [{ url: image, width: 686, height: 274, alt: "풍덩에서 같이 관람해요" }],
    },
  };
}

export default async function PromotionDetailRoutePage({ params }: PageProps) {
  const { performaceId } = await params;
  const cookieStore = await cookies();
  if (!performaceId) {
    notFound();
  }

  return (
    <div className="bg-grey-100 w-full">
      <PromotionDetailBoundary>
        <PromotionDetailPage
          performaceId={performaceId}
          isGuest={
            !hasAuthSessionCookie(
              cookieStore.get("accessToken")?.value,
              cookieStore.get("refreshToken")?.value
            )
          }
        />
      </PromotionDetailBoundary>
    </div>
  );
}
