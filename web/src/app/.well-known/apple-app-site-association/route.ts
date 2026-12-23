export const dynamic = "force-dynamic";

export function GET() {
  const { IOS_APP_ID_PREFIX: prefix, IOS_BUNDLE_ID: id } = process.env;
  if (!prefix || !/^[A-Z0-9]{10}$/.test(prefix) || !id || !/^[\w-]+(\.[\w-]+)+$/.test(id)) {
    return new Response(null, { status: 404 });
  }
  const paths = ["NOT /api/*", "NOT /_next/*", "NOT /.well-known/*", "/*"];
  return Response.json({ applinks: { apps: [], details: [{ appID: prefix + "." + id, paths }] } });
}
