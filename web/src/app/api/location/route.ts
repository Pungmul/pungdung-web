import { ACCOUNT_HEADER } from "@/core/api/account-context";
import {
  createValidatedUpstreamResponse,
  fetchWithRefresh,
  proxyFailureError,
} from "@/core/api/server";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const response = await fetchWithRefresh(
      `${process.env.BASE_URL}/api/location/my-location`
    );
    return await createValidatedUpstreamResponse(response);
  } catch (error) {
    return proxyFailureError(error);
  }
}

export async function POST(req: Request) {
  try {
    const { latitude, longitude } = await req.json();
    const response = await fetchWithRefresh(
      `${process.env.BASE_URL}/api/location/update`,
      {
        method: "POST",
        signal: req.signal,
        expectedAccountHash: req.headers.get(ACCOUNT_HEADER),
        body: JSON.stringify({ latitude, longitude }),
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
    return await createValidatedUpstreamResponse(response);
  } catch (error) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    return proxyFailureError(error);
  }
}
