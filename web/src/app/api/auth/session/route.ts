import { cookies } from "next/headers";

import { z } from "zod";

import { type AppSnapshot, isProfileImageUrl, UNKNOWN_SESSION } from "@pungdung/bridge-contract";

import { validateUpstreamJsonResponse } from "@/core/api/server";
import { refreshAccessToken } from "@/core/api/server/fetchWithRefresh";
import { updateTokenCookies } from "@/core/api/server/update-token-cookies";

const member = z.object({
  username: z.string().trim().min(1),
  profile: z.object({ fullFilePath: z.string().trim() }).optional().catch(undefined),
});

function respond(snapshot: AppSnapshot) {
  return Response.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const jar = await cookies();
  const token = jar.get("accessToken")?.value;
  const refreshToken = jar.get("refreshToken")?.value;
  if (!token && !refreshToken) {
    return respond({ auth: { status: "unauthenticated", username: null, verifiedAt: Date.now() }, profile: null });
  }
  try {
    const signal = AbortSignal.timeout(5000);
    const loadMember = (accessToken: string) => fetch(`${process.env.BASE_URL}/api/member`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal,
    });
    let response = token ? await loadMember(token) : null;
    if (refreshToken && (!response || response.status === 401)) {
      const tokens = await refreshAccessToken(refreshToken);
      await updateTokenCookies(tokens);
      response = await loadMember(tokens.accessToken);
    }
    if (!response) return respond(UNKNOWN_SESSION);
    if (response.status === 401 && !refreshToken) {
      return respond({ auth: { status: "unauthenticated", username: null, verifiedAt: Date.now() }, profile: null });
    }
    if (!response.ok) return respond(UNKNOWN_SESSION);
    const envelope = await validateUpstreamJsonResponse(response);
    if (!envelope.ok || !envelope.data.isSuccess) return respond(UNKNOWN_SESSION);
    const result = member.safeParse(envelope.data.response);
    if (!result.success) return respond(UNKNOWN_SESSION);
    const profileImageUrl = result.data.profile?.fullFilePath;
    return respond({
      auth: { status: "authenticated", username: result.data.username, verifiedAt: Date.now() },
      profile: { profileImageUrl: isProfileImageUrl(profileImageUrl) ? profileImageUrl : null },
    });
  } catch {
    return respond(UNKNOWN_SESSION);
  }
}
