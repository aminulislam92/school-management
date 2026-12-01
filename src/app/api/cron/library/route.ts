// POST /api/cron/library — run every day at 08:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/library
// The library's bell (T16.6, src/server/library/library-job.ts): books due soon, books late,
// cards ending soon. Safe to run more than once a day.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runLibraryNotices } from "@/server/library/library-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runLibraryNotices(toDhakaYmd(new Date()));
  return Response.json({ ok: true, told: report.schools.reduce((s, r) => s + r.told, 0), schools: report.schools });
}
