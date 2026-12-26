"use server";

import { cookies } from "next/headers";

import { AuthError } from "./auth-error.class";
import { clearTokenCookies } from "./clean-token-cookies";
import { RefreshTokenResponse } from "./type";
import { updateTokenCookies } from "./update-token-cookies";
import { ACCOUNT_MISMATCH, accountHash } from "../account-context";
import { decodeAccessTokenUsername } from "../decode-access-token-username";

function matchesAccount(token: string | undefined, expected: string | null | undefined) {
  if (expected === undefined) return true;
  const username = decodeAccessTokenUsername(token);
  return !!username && accountHash(username) === expected;
}

function accountMismatch() {
  return Response.json({
    code: ACCOUNT_MISMATCH,
    message: "로그인 계정이 변경됐어요. 새로고침 후 다시 시도해 주세요.",
    response: null,
    isSuccess: false,
  }, { status: 409 });
}

const MAX_RETRY = 5;

export async function fetchWithRefresh(
  input: RequestInfo | URL,
  init?: RequestInit & { expectedAccountHash?: string | null },
  retryCount = 0
): Promise<Response> {
  try {
    const { expectedAccountHash, ...request } = init ?? {};
    const { signal } = request;
    signal?.throwIfAborted();
    const cookieStore = await cookies();
    const accessToken = cookieStore.get("accessToken")?.value;
    const refreshToken = cookieStore.get("refreshToken")?.value;

    if (!refreshToken) {
      console.warn("refreshToken is not exist");
      throw new AuthError("Authentication required - please login");
    }

    async function renewSession(token: string) {
      signal?.throwIfAborted();
      if (!matchesAccount(token, expectedAccountHash)) return false;
      const newTokens = await refreshAccessToken(token, signal);
      signal?.throwIfAborted();
      if (!matchesAccount(newTokens.accessToken, expectedAccountHash)) return false;
      await updateTokenCookies(newTokens);
      return true;
    }

    if (!accessToken && !(await renewSession(refreshToken))) return accountMismatch();

    // 인증은 쿠키의 토큰으로만 처리하며, 화면에서 보낸 값은 계정 불일치 차단에만 쓴다.
    const newAccessToken = cookieStore.get("accessToken")?.value;

    signal?.throwIfAborted();
    if (!matchesAccount(newAccessToken, expectedAccountHash)) return accountMismatch();

    // 원래 요청 실행
    const response = await fetch(input, {
      ...request,
      headers: {
        ...request.headers,
        Authorization: `Bearer ${newAccessToken}`,
      },
    });

    if (response.status !== 401 && response.status !== 403) {
      return response;
    }

    if (retryCount >= MAX_RETRY) {
      throw new AuthError("Authentication failed - please login again");
    }

    if (!(await renewSession(refreshToken))) return accountMismatch();
    return fetchWithRefresh(input, init, retryCount + 1);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    // 토큰 관련 에러인 경우 쿠키 정리
    if (
      error instanceof Error &&
      // (error.message.includes("Authentication") ||
      error.message.includes("token")
    ) {
      clearTokenCookies();
    }
    throw error;
  }
}

export async function refreshAccessToken(
  refreshToken: string,
  signal?: AbortSignal | null
): Promise<RefreshTokenResponse> {
  const refreshResponse = await fetch(
    `${process.env.BASE_URL}/api/member/refresh`,
    {
      method: "POST",
      signal: signal ?? null,
      headers: {
        "Content-Type": "application/json",
        refreshToken: refreshToken,
      },
    }
  );

  if (!refreshResponse.ok) {
    throw new AuthError("Token refresh failed - please login again");
  }

  const { response } = await refreshResponse.json();
  const { accessToken, refreshToken: newRefreshToken } = response;

  if (!accessToken) {
    throw new AuthError("Invalid token response");
  }

  return { accessToken, refreshToken: newRefreshToken };
}
