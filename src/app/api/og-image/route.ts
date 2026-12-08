// GET /api/og-image — the picture a shared link of this school's website shows (T19.1): the home
// page's first slide, else the logo on the website's colour (src/server/school/favicon.ts). JPEG,
// 1200×630, as Facebook and WhatsApp want. Same address on every site; cached a few hours.
import { getCurrentSchool } from "@/lib/tenant";
import { shareImage } from "@/server/school/favicon";

export async function GET() {
  const jpg = await shareImage(await getCurrentSchool());
  return new Response(new Uint8Array(jpg), {
    headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpg.length), "Cache-Control": "public, max-age=21600, stale-while-revalidate=86400" },
  });
}
