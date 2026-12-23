import { resolveClientApiBody } from "@/core/api/client";

import { promotionDetailSchema } from "../client/dto.schema";

const previewSchema = promotionDetailSchema.pick({
  title: true,
  performanceImageInfoList: true,
});

export async function loadPromotionPreview(publicId: string) {
  if (!process.env.BASE_URL || !/^[\w-]+$/.test(publicId)) return null;

  try {
    const response = await fetch(
      `${process.env.BASE_URL}/api/performances/${publicId}/detail`,
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) }
    );
    const detail = resolveClientApiBody(
      await response.json(),
      response.ok,
      response.status,
      previewSchema
    );
    return {
      title: detail.title,
      poster: detail.performanceImageInfoList[0],
    };
  } catch {
    return null;
  }
}
