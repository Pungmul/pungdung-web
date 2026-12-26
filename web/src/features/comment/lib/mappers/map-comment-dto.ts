import type { ImageObject } from "@/shared/types/image";

import { commentDtoSchema } from "../../api/client/dto.schema";
import type { Comment } from "../../types";

const EMPTY_COMMENT_PROFILE: ImageObject = {
  id: 0,
  originalFilename: "",
  convertedFileName: "",
  fullFilePath: "",
  fileType: "",
  fileSize: 0,
  createdAt: "",
};

export function mapCommentDtoToComment(raw: unknown): Comment {
  const dto = commentDtoSchema.parse(raw);

  return {
    commentId: dto.commentId,
    postId: dto.postId,
    parentId: dto.parentId,
    content: dto.content,
    anonymity: dto.anonymity,
    likedNum: dto.likedNum ?? 0,
    isLiked: dto.isLiked ?? false,
    isMine: dto.isMine ?? false,
    isPostAuthor: dto.isPostAuthor,
    // userName null만 탈퇴/삭제로 본다. (authorUsername null과는 별개 — 자유게시판 정상값)
    userName: dto.userName ?? "탈퇴한 회원",
    profile: dto.profile ?? EMPTY_COMMENT_PROFILE,
    createdAt: dto.createdAt,
    replies: (dto.replies ?? []).map(mapCommentDtoToComment),
  };
}
