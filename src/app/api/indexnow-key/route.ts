// GET /<key>.txt on a school's site (src/proxy.ts sends it here as /api/indexnow-key?k=<key>):
// IndexNow's key file (T19.8) — the key itself as plain text, only when it is this school's key.
import { getCurrentSchool } from "@/lib/tenant";
import { isSchoolKey } from "@/server/seo/indexnow";

export async function GET(request: Request) {
  // after the proxy's rewrite the route may still see the visitor's address (/<key>.txt)
  const url = new URL(request.url);
  const key = url.searchParams.get("k") ?? /\/([0-9a-f]{32})\.txt$/.exec(url.pathname)?.[1] ?? "";
  const school = await getCurrentSchool();
  if (!school || school.status !== "ACTIVE" || !(await isSchoolKey(school.id, key))) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" } });
}
