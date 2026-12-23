"use client";

import Button from "@/shared/components/buttons/Button";
import { useScreenRouter } from "@/shared/lib/useScreenRouter";

export function ChatLoadFailFallback() {
  const router = useScreenRouter();
  const handleBackToInbox = async () => {
    const href = "/chats/r/inbox";
    await router.replace(href);
  };
  return (
    <div className="flex flex-col items-center justify-center h-full">
      <h1>채팅방에 접근할 수 없어요</h1>
      <Button onClick={handleBackToInbox}>목록으로 돌아가기</Button>
    </div>
  );
};
