import type { Comment } from "../../types";

export function CommentAuthor({ comment }: {
  comment: Pick<Comment, "userName" | "isPostAuthor">;
}) {
  return (
    <div className={`flex min-w-0 text-[12px] md:text-[13px] ${comment.isPostAuthor ? "text-primary" : "text-grey-800"}`}>
      <span className="truncate">{comment.userName}</span>
      {comment.isPostAuthor && <span className="shrink-0 ml-1">(작성자)</span>}
    </div>
  );
}
