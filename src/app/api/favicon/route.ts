// GET /api/favicon?size=32 — the browser-tab icon of this site (also served at /favicon.ico: the
// proxy points it here). A school's own logo, square on a clear background; a school without a
// logo, or the main site, gets a plain book on its website colour (src/server/school/favicon.ts).
// The address is the same on every school's site, so browsers keep one per site; an hour's cache
// lets a new logo show soon.
import { getCurrentSchool } from "@/lib/tenant";
import { faviconSize, siteIcon } from "@/server/school/favicon";

export async function GET(request: Request) {
  const size = faviconSize(new URL(request.url).searchParams.get("size"));
  const school = await getCurrentSchool();
  const png = await siteIcon(school, size);
  return new Response(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(png.length),
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}
