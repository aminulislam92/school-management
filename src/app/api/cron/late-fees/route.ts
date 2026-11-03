// POST /api/cron/late-fees — run every day (e.g. at 00:30 Dhaka time) by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/late-fees
// Brings late fees on overdue invoices up to date for every active school (src/server/fees/late-fees-job.ts).
// Safe to run more than once a day.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runLateFees } from "@/server/fees/late-fees-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runLateFees(toDhakaYmd(new Date()));
  return Response.json({ ok: true, invoices: report.reduce((s, r) => s + r.changed, 0), schools: report });
}
