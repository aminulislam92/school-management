// POST /api/cron/transport-papers — run every day at 09:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/transport-papers
// Vehicles' papers ending within 30 days or ended: the bell of those who run transport (T17.5,
// src/server/transport/papers.ts). Safe to run more than once a day.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runTransportPaperNotices } from "@/server/transport/papers";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runTransportPaperNotices(toDhakaYmd(new Date()));
  return Response.json({ ok: true, told: report.schools.reduce((s, r) => s + r.told, 0), schools: report.schools });
}
