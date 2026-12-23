"use client";

import { useSearchParams } from "next/navigation";

import { PencilIcon } from "@heroicons/react/24/outline";

import { useLoginRequiredConfirmAction } from "@/features/auth";

import { useScrollHideComponent } from "@/shared";
import { WebViewLink } from "@/shared/components/ResponsiveLink";

export function PostingButton({
  boardID,
  isGuest = false,
}: {
  boardID: number | "promote";
  isGuest?: boolean;
}) {
  // 스크롤 방향에 따라 하단 작성 버튼 표시 토글
  const { componentRef, isVisible } = useScrollHideComponent();
  const searchParams = useSearchParams();
  const tabIdParam = searchParams.get("tab");
  const tabBoardId = Number(tabIdParam);
  const canUseTabBoardId =
    typeof boardID === "number" && Number.isFinite(tabBoardId) && tabBoardId > 0;
  const postingBoardId = canUseTabBoardId ? tabBoardId : boardID;
  const { requestLogin } = useLoginRequiredConfirmAction();

  return (
    <div
      ref={componentRef}
      className={`fixed pointer-events-none bottom-3 flex justify-center w-full p-2 z-30 transition-transform duration-500 will-change-transform ${isVisible ? "max-md:-translate-y-5 md:translate-y-0" : "translate-y-[120%]"
        }`}
    >
      <WebViewLink
        className="pointer-events-auto px-3 py-2 bg-background rounded-full flex items-center justify-center border border-grey-300 shadow-md"
        href={{
          pathname: `/board/p`,
          query: {
            boardId: postingBoardId,
          },
        }}
        scroll={false}
        onClick={(event) => {
          if (!isGuest) {
            return;
          }

          event.preventDefault();
          requestLogin();
        }}
      >
        <div className="text-[14px] text-grey-800">게시글 작성</div>
        <div
          className="flex justify-center items-center size-6 p-1"
        >
          <PencilIcon className="size-full text-primary" />
        </div>
      </WebViewLink>
    </div>
  );
}
