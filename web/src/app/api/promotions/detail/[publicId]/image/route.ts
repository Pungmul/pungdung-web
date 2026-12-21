import path from "node:path";
import sharp from "sharp";

import {
  loadPromotionPreview,
  MAX_PROMOTION_POSTER_FILE_BYTES,
} from "@/features/promotion/server";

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

async function readPosterBytes(response: Response) {
  if (!response.body) return null;

  const length = Number(response.headers.get("content-length"));
  if (!response.ok || length > MAX_PROMOTION_POSTER_FILE_BYTES) {
    await response.body.cancel();
    return null;
  }

  const capacity = Number.isSafeInteger(length) && length > 0
    ? length
    : MAX_PROMOTION_POSTER_FILE_BYTES;
  const bytes = Buffer.alloc(capacity);
  const reader = response.body.getReader();
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return bytes.subarray(0, size);
    if (value.byteLength > capacity - size) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.byteLength;
  }
}

async function loadPoster(imageUrl: string) {
  const url = new URL(imageUrl);
  const hostname = process.env.IMAGE_HOSTNAME;
  if (!hostname || url.origin !== `https://${hostname}`) return null;

  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  const bytes = await readPosterBytes(response);
  if (!bytes) return null;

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
