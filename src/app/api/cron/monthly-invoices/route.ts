// POST /api/cron/monthly-invoices — run on the 1st of every month by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/monthly-invoices
// Bills this month's monthly fees for every active school (src/server/fees/invoices.ts).
// Safe to run more than once: a month is never billed twice.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runMonthlyInvoices } from "@/server/fees/invoices";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runMonthlyInvoices(toDhakaYmd(new Date()));
  return Response.json({ ok: true, made: report.reduce((s, r) => s + r.made, 0), schools: report });
}
