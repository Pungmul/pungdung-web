import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ImageObject } from "@/shared/types/image/type";

import type { Comment } from "../../types";

import { CommentMenu } from "./CommentMenu";

const profile = {
  id: 0,
  originalFilename: "",
  convertedFileName: "",
  fullFilePath: "",
  fileType: "image/jpeg",
  fileSize: 0,
  createdAt: "",
} satisfies ImageObject;

const commentFixture: Comment = {
  commentId: 10,
  postId: 2,
  parentId: null,
  content: "c",
  anonymity: false,
  likedNum: 0,
  isLiked: false,
  isMine: true,
  isPostAuthor: false,
  userName: "u",
  profile,
  createdAt: "",
  replies: [],
};

const deleteSpy = vi.fn();
const reportSpy = vi.fn();

vi.mock("../../hooks/actions", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../hooks/actions")>();
  return {
    ...actual,
    useCommentMenuDelete: vi.fn(() => deleteSpy),
    useCommentMenuReportOpen: vi.fn(() => reportSpy),
  };
});

vi.mock("@/shared/hooks", () => ({
  useAnchorDropdownPlacement: vi.fn(() => ({ openUpward: false })),
  useClickOutside: vi.fn(),
}));

describe("CommentMenu", () => {
  beforeEach(() => {
    deleteSpy.mockReset();
    reportSpy.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it.each([null, 9])("내 댓글과 답글에는 삭제만 표시한다 (parentId: %s)", async (parentId) => {
    const user = userEvent.setup({ delay: null });
    render(<CommentMenu comment={{ ...commentFixture, parentId }} menuLabel="댓글 메뉴" />);

    await user.click(screen.getByRole("button", { name: "댓글 메뉴" }));

    expect(screen.queryByRole("menuitem", { name: "신고" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "삭제" }));

    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(reportSpy).not.toHaveBeenCalled();
  });

  it.each([null, 10])("다른 사람의 댓글과 대댓글은 삭제 메뉴를 렌더링하지 않는다 (parentId: %s)", async (parentId) => {
    const user = userEvent.setup({ delay: null });
    render(<CommentMenu comment={{ ...commentFixture, parentId, isMine: false }} menuLabel="댓글 메뉴" />);

    await user.click(screen.getByRole("button", { name: "댓글 메뉴" }));

    await user.click(screen.getByRole("menuitem", { name: "신고" }));
    expect(reportSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem", { name: "삭제" })).not.toBeInTheDocument();
  });

});
