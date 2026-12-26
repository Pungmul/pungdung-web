import { resolveClientApiBody } from "@/core/api/client/resolve-client-api-body";

import { getGuestRoutePolicy, type GuestRoutePolicy } from "./route-policy";

import { briefBoardInfoListDtoSchema } from "@/features/board/api/client";

const boardRoutePattern = /^\/board\/(\d+)\/?$/;
const postDetailRoutePattern = /^\/board\/d\/(\d+)\/?$/;

function getApiUrl(path: string): string | null {
  const baseUrl = process.env.BASE_URL;
  return baseUrl ? new URL(path, baseUrl).toString() : null;
}

async function fetchApiResponse<T>(
  path: string,
  responseSchema: Parameters<typeof resolveClientApiBody<T>>[3]
): Promise<T | null> {
  const url = getApiUrl(path);
  if (!url) return null;

  try {
    const response = await fetch(url, { cache: "no-store" });
    const raw = await response.json().catch(() => null);
    return resolveClientApiBody(raw, response.ok, response.status, responseSchema);
  } catch {
    return null;
  }
}

/** API의 공개 여부를 확인할 수 없으면 게스트 접근을 허용하지 않는다. */
async function isPublicBoard(boardId: number): Promise<boolean> {
  const boardList = await fetchApiResponse(
    "/api/boards",
    briefBoardInfoListDtoSchema
  );
  return boardList?.some(
    (board) => String(board.id) === String(boardId) && board.isPublic
  ) ?? false;
}

export async function resolveGuestRoutePolicy(
  pathname: string,
  search: string = ""
): Promise<GuestRoutePolicy | "post-detail"> {
  const boardMatch = boardRoutePattern.exec(pathname);
  if (boardMatch) {
    return (await isPublicBoard(Number(boardMatch[1])))
      ? "public"
      : "member-only";
  }

  // 상세 GET은 조회수를 증가시키므로 서버 페이지에서 공개 본문 응답으로 판정한다.
  if (postDetailRoutePattern.test(pathname)) return "post-detail";

  return getGuestRoutePolicy(pathname, search);
}
