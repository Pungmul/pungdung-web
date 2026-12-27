"use client";

import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

import { getRuntimeEnvironment } from "@/shared/lib/view/isWebViewUserAgent";

const postLink = 'a[href^="/board/d/"]';

function rememberScroll(event: MouseEvent<HTMLDivElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!(event.target instanceof Element) || !event.target.closest(postLink)) return;
  if (getRuntimeEnvironment() === "webview") return;

  // Next가 관리하는 라우트 정보는 유지하고 현재 방문 기록에만 위치를 남긴다.
  history.replaceState({ ...history.state, boardScrollTop: document.body.scrollTop }, "");
}

export function BoardListLayout({ boardId, children }: { boardId: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const isList = usePathname() === `/board/${boardId}`;

  useEffect(() => {
    const container = content.current;
    const top = history.state?.boardScrollTop;
    if (!isList || !container || typeof top !== "number" || top <= 0) return;

    // 상세 화면의 높이 제한이 해제되고 목록이 실제 크기로 배치된 뒤 복원한다.
    const observer = new ResizeObserver(() => {
      if (!container.querySelector(postLink)) return;
      observer.disconnect();

      const { body } = document;
      if (body.scrollTop === 0 && body.scrollHeight - body.clientHeight >= top) {
        body.scrollTop = top;
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [isList]);

  return (
    <div
      ref={content}
      className="z-10 w-full md:max-w-[768px]"
      onClickCapture={isList ? rememberScroll : undefined}
    >
      {children}
    </div>
  );
}
