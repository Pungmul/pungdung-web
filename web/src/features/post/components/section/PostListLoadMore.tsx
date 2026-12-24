"use client";

import { useEffect, useState } from "react";

import ObserveTrigger from "@/shared/components/ObserveTrigger";

interface PostListLoadMoreProps {
  isError: boolean;
  onLoadMore: (() => void) | undefined;
}

const triggerCondition = { rootMargin: "0px 0px 60px 0px" };

export function PostListLoadMore({ isError, onLoadMore }: PostListLoadMoreProps) {
  const [needsRetry, setNeedsRetry] = useState(isError);

  // 기존 페이지의 백그라운드 갱신은 다음 페이지 실패 상태를 지우지 않는다.
  useEffect(() => {
    if (isError) setNeedsRetry(true);
  }, [isError]);

  if (isError || needsRetry) {
    return (
      <li className="py-4 text-center text-sm text-grey-600">
        <span role="status">다음 게시글을 불러오지 못했어요.</span>
        <button
          type="button"
          className="ml-2 font-semibold underline disabled:opacity-50"
          disabled={!onLoadMore}
          onClick={onLoadMore}
        >
          다시 시도
        </button>
      </li>
    );
  }

  if (!onLoadMore) return null;

  return (
    <li>
      <ObserveTrigger trigger={onLoadMore} triggerCondition={triggerCondition} />
    </li>
  );
}
