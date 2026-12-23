export const dynamic = "force-dynamic";

export function GET() {
  const id = process.env.ANDROID_PACKAGE;
  const fingerprints = process.env.ANDROID_SHA256_CERT_FINGERPRINTS?.split(",").map(value => value.trim().toUpperCase());
  if (!id || !/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(id) ||
      !fingerprints?.length || !fingerprints.every(value => /^([A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(value))) {
    return new Response(null, { status: 404 });
  }
  return Response.json([{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: id,
      sha256_cert_fingerprints: fingerprints,
    },
  }]);
}
