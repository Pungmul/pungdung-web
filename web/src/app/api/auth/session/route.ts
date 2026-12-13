import { cookies } from "next/headers";

import { z } from "zod";

import { type AuthSnapshot, UNKNOWN_SESSION } from "@pungdung/bridge-contract";

import { validateUpstreamJsonResponse } from "@/core/api/server";

const member = z.object({ username: z.string().trim().min(1) });

function respond(snapshot: AuthSnapshot) {
  return Response.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const jar = await cookies();
  const token = jar.get("accessToken")?.value;
  const refreshable = Boolean(jar.get("refreshToken")?.value);
  if (!token && !refreshable) {
    return respond({ status: "unauthenticated", username: null, verifiedAt: Date.now() });
  }
  // 여러 웹뷰가 동시에 토큰을 갱신하지 않도록 기존 웹 인증 흐름에 갱신을 맡긴다.
  if (!token) return respond(UNKNOWN_SESSION);
  try {
    const response = await fetch(`${process.env.BASE_URL}/api/member`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 && !refreshable) {
      return respond({ status: "unauthenticated", username: null, verifiedAt: Date.now() });
    }
    if (!response.ok) return respond(UNKNOWN_SESSION);
    const envelope = await validateUpstreamJsonResponse(response);
    if (!envelope.ok || !envelope.data.isSuccess) return respond(UNKNOWN_SESSION);
    const result = member.safeParse(envelope.data.response);
    if (!result.success) return respond(UNKNOWN_SESSION);
    return respond({ status: "authenticated", username: result.data.username, verifiedAt: Date.now() });
  } catch {
    return respond(UNKNOWN_SESSION);
  }
}
