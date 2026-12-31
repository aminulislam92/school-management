// POST /api/cron/search-console — run every night by the server's scheduler (scripts/cron.mjs):
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/search-console
// Submits the sitemap of every open school not yet in Google Search Console and re-reads the
// status of the others every 3 days (src/server/seo/search-console.ts). Does nothing until the
// super admin connects a Google account on /super/search.
import { isCronRequest } from "@/server/cron-auth";
import { runSearchConsoleJob } from "@/server/seo/search-console";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ok: true, ...(await runSearchConsoleJob()) });
}
