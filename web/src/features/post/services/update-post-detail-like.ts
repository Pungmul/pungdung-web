import type { PostLikeSnapshot } from "../types";

export function updatePostDetailLike<T extends { isLiked: boolean; likedNum: number }>(
  oldData: T | null | undefined,
  data: PostLikeSnapshot
): T | null | undefined {
  if (!oldData) {
    return oldData;
  }

  return {
    ...oldData,
    likedNum: data.likedNum,
    isLiked: data.liked,
  };
}
