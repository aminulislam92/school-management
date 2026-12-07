// POST /api/cron/files-purge — run every night at 03:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/files-purge
// Files in a school's trash for 30 days are deleted for good, each written in the school's audit
// log (T18.4, src/server/files/trash.ts). Safe to run more than once.
import { isCronRequest } from "@/server/cron-auth";
import { runFilePurge } from "@/server/files/trash";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runFilePurge();
  return Response.json({ ok: true, purged: report.schools.reduce((s, r) => s + r.purged, 0), schools: report.schools });
}
