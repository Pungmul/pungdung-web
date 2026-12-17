"use client";

import { useEffect, useState } from "react";

import { AlertDialog, ListEmptyView } from "@/shared/components";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";

export function PostLoadFailure({ onRetry }: { onRetry: () => void }) {
  const router = useScreenRouter();
  const [dialog, setDialog] = useState<"open" | "dismissed" | "confirmed">("open");

  useEffect(() => {
    if (dialog !== "confirmed") return;
    // 앱의 모달 닫힘 신호가 먼저 전달된 뒤에 화면을 닫는다.
    const fallback = window.history.length > 1 ? undefined : () => router.replace("/board/main");
    router.back(fallback);
  }, [dialog, router]);

  if (dialog === "open") {
    return (
      <AlertDialog
        isOpen
        title="게시글을 불러오지 못했어요"
        message="확인을 누르면 이전 화면으로 돌아가요."
        onConfirm={() => setDialog("confirmed")}
        onClose={() => setDialog("dismissed")}
      />
    );
  }

  return (
    <ListEmptyView
      message="게시글을 불러오지 못했어요."
      action={
        <button type="button" className="py-3 text-primary" onClick={onRetry}>
          다시 시도
        </button>
      }
      className="min-h-[292px] bg-background"
    />
  );
}
