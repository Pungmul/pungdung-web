"use client";
import { useRouter } from "next/navigation";

import Button from "@/shared/components/buttons/Button";
import { replaceNativeUrl } from "@/shared/lib/native-app-info";

export function ChatLoadFailFallback() {
  const router = useRouter();
  const handleBackToInbox = async () => {
    const href = "/chats/r/inbox";
    if (await replaceNativeUrl(href) === "unavailable") router.replace(href);
  };
  return (
    <div className="flex flex-col items-center justify-center h-full">
      <h1>채팅방에 접근할 수 없어요</h1>
      <Button onClick={handleBackToInbox}>목록으로 돌아가기</Button>
    </div>
  );
};
