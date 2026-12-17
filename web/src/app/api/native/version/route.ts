export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const platform = new URL(request.url).searchParams.get("platform");
  if (platform !== "ios" && platform !== "android") return new Response(null, { status: 400 });
  const ios = platform === "ios";
  const minimum = ios ? process.env.IOS_MIN_VERSION : process.env.ANDROID_MIN_VERSION;
  const latest = ios ? process.env.IOS_LATEST_VERSION : process.env.ANDROID_LATEST_VERSION;
  const storeId = ios ? process.env.IOS_APP_STORE_ID : process.env.ANDROID_PACKAGE;
  const headers = { "Cache-Control": "no-store" };
  if (!minimum && !latest) return new Response(null, { status: 204, headers });
  if (!storeId) return new Response(null, { status: 503, headers });
  return Response.json({ minimum: minimum || "0.0.0", latest: latest || minimum, storeId }, { headers });
}
