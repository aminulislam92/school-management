// POST /api/cron/admission-reminders — run every day at 10:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/admission-reminders
// Reminds the chosen children's guardians of their last day to get admitted (T10.2,
// src/server/admission/deadline-job.ts). Safe to run more than once a day.
import { toDhakaYmd } from "@/lib/dates";
import { isCronRequest } from "@/server/cron-auth";
import { runAdmissionReminders } from "@/server/admission/deadline-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runAdmissionReminders(toDhakaYmd(new Date()));
  return Response.json({ ok: true, reminders: report.reduce((s, r) => s + r.reminders, 0), schools: report });
}
