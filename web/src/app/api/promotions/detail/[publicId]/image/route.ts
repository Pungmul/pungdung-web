import path from "node:path";
import sharp from "sharp";

import {
  loadPromotionPreview,
  MAX_PROMOTION_POSTER_FILE_BYTES,
} from "@/features/promotion/server";

const posterOrigin = "https://pungmul-s3-bucket.s3.ap-northeast-2.amazonaws.com";

// 343×137 카드의 2배 해상도. 포스터 하단은 카드 밖으로 이어진다.
const width = 343 * 2;
const height = 137 * 2;
// 원본 PNG의 오른쪽 12px, 하단 10px은 투명 여백이다.
const brandWidth = 288;
const brandHeight = 132;
const gap = 18 * 2;
const posterWidth = 110 * 2;
const posterHeight = 156 * 2;
const posterTop = 12 * 2;
const visibleHeight = height - posterTop;

async function loadPoster(imageUrl: string) {
  const url = new URL(imageUrl);
  if (url.origin !== posterOrigin) return null;

  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (
    !response.ok ||
    Number(response.headers.get("content-length")) > MAX_PROMOTION_POSTER_FILE_BYTES
  ) {
    return null;
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_PROMOTION_POSTER_FILE_BYTES) return null;

  const mask = Buffer.from(
    `<svg width="${posterWidth}" height="${visibleHeight}">
      <rect width="${posterWidth}" height="${posterHeight}" rx="12"/>
    </svg>`
  );
  return sharp(bytes)
    .autoOrient()
    .resize(posterWidth, posterHeight)
    .extract({ left: 0, top: 0, width: posterWidth, height: visibleHeight })
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ publicId: string }> }
) {
  const { publicId } = await params;
  const preview = await loadPromotionPreview(publicId);
  const poster = preview?.poster
    ? await loadPoster(preview.poster.imageUrl).catch(() => null)
    : null;
  const left = (width - brandWidth - (poster ? gap + posterWidth : 0)) / 2;
  const image = await sharp({
    create: { width, height, channels: 3, background: "#f7f7f8" },
  })
    .composite([
      {
        input: path.join(process.cwd(), "public/logos/promotion-share.png"),
        left,
        top: (height - brandHeight) / 2,
      },
      ...(poster
        ? [{ input: poster, left: left + brandWidth + gap, top: posterTop }]
        : []),
    ])
    .png()
    .toBuffer();

  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": poster ? "public, s-maxage=3600" : "no-store",
    },
  });
}
