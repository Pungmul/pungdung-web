import { z } from "zod";

import { validateUpstreamJsonResponse } from "@/core/api/server";

import { getTimeSincePosted } from "@/shared/lib/parseDateString";

import type { PostBody } from "../../types/post-article-detail.types";
import { imageObjectSchema } from "../client/dto.schema";

const publicContentSchema = z.object({
  postId: z.number().int(),
  categoryId: z.number().int(),
  title: z.string().nullish(),
  content: z.string().nullish(),
  author: z.string().optional(),
  imageList: z.array(imageObjectSchema),
  createdAt: z.string(),
  isPublic: z.literal(true),
  hide: z.literal(false),
});

class PublicContentUnavailable extends Error {}

async function fetchPublicContent(postId: number) {
  const url = `${process.env.BASE_URL}/api/posts/${postId}/content`;
  const response = await fetch(url, { cache: "no-store" });
  const result = await validateUpstreamJsonResponse(response);
  if (response.status === 404 && result.ok && result.data.code === "POST_018") {
    throw new PublicContentUnavailable();
  }
  if (!response.ok || !result.ok || !result.data.isSuccess) {
    throw new Error("게시글 본문 조회 실패");
  }
  const dto = publicContentSchema.parse(result.data.response);
  if (dto.postId !== postId) throw new Error("게시글 ID 불일치");
  return dto;
}

type ContentResult =
  | { kind: "public"; content: PostBody }
  | { kind: "legacy" }
  | { kind: "error" };

export async function loadPostContent(postId: number): Promise<ContentResult> {
  try {
    const dto = await fetchPublicContent(postId);
    const createdAt = /(?:Z|[+-]\d\d:\d\d)$/.test(dto.createdAt)
      ? dto.createdAt
      : `${dto.createdAt}+09:00`;
    return {
      kind: "public",
      content: {
        postId,
        categoryId: dto.categoryId,
        title: dto.title ?? "",
        content: dto.content ?? "",
        author: dto.author ?? "",
        imageList: dto.imageList,
        timeSincePostedText: getTimeSincePosted(createdAt).timeSincePostedText,
      },
    };
  } catch (error) {
    // 소속 전용 글과 삭제된 글은 같은 POST_018을 반환한다.
    if (error instanceof PublicContentUnavailable) return { kind: "legacy" };
    return { kind: "error" };
  }
}
