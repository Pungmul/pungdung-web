import { cookies, headers } from "next/headers";

import { hasAuthSessionCookie } from "@/features/auth";
import {
  BoardMainPageContent,
  BoardMainPageLoadError,
  filterBoardsForMainPage,
  loadBoardInfoListResult,
} from "@/features/board";

import { isWebViewUserAgent } from "@/shared/lib/view/isWebViewUserAgent";

import { NativeBoardLayouts } from "./NativeBoardLayouts";

export const metadata = {
  title: "풍덩 | 게시판",
  description: "풍덩의 게시판 페이지 입니다.",
};

export const dynamic = "force-dynamic";

async function loadBoardMain() {
  const result = await loadBoardInfoListResult();
  return { result, time: Date.now() };
}

export default async function BoardMainPage() {
  const cookieStore = await cookies();
  const { result, time } = await loadBoardMain();
  const isGuest = !hasAuthSessionCookie(
    cookieStore.get("accessToken")?.value,
    cookieStore.get("refreshToken")?.value
  );

  if (!result.ok) {
    return <BoardMainPageLoadError errorKind={result.errorKind} />;
  }

  const boardList = filterBoardsForMainPage(result.data);
  const inApp = isWebViewUserAgent((await headers()).get("user-agent") ?? "");
  return (
    <>
      <BoardMainPageContent boardList={boardList} time={time} isGuest={isGuest} />
      {inApp && <NativeBoardLayouts boards={boardList} isGuest={isGuest} />}
    </>
  );
}
