"use client";

import { CommentComposer } from "./CommentComposer";
import { CommentsThread } from "./CommentsThread";
import { useCommentsListComposerState } from "../../hooks/state";
import type { Comment as CommentType } from "../../types";

interface CommentsListProps {
  comments: CommentType[];
  postId: number;
  isPostAuthor: boolean;
}

export const CommentsList: React.FC<CommentsListProps> = ({
  comments,
  postId,
  isPostAuthor,
}) => {
  const composerState = useCommentsListComposerState();

  return (
    <div className="flex h-full w-full flex-grow flex-col bg-grey-100">
      <div className="flex flex-grow flex-col">
        <CommentsThread
          comments={comments}
          postId={postId}
          {...composerState}
        />
      </div>

      <CommentComposer
        postId={postId}
        isPostAuthor={isPostAuthor}
        variant="sticky"
        {...composerState}
      />
    </div>
  );
};
