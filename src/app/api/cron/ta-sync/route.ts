// POST /api/cron/ta-sync — run every 5 minutes by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/ta-sync
// Brings every school's ZKTeco machines up to date with its students and staff (T23.3,
// src/server/time-attendance/sync-job.ts): new PINs, changes, people who left. Safe to run twice.
import { isCronRequest } from "@/server/cron-auth";
import { runMachineSync } from "@/server/time-attendance/sync-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const done = await runMachineSync();
  return Response.json({ ok: true, schools: done.length, put: done.reduce((s, d) => s + d.put, 0), removed: done.reduce((s, d) => s + d.removed, 0), staffDays: done.reduce((s, d) => s + d.staffDays, 0), studentDays: done.reduce((s, d) => s + d.studentDays, 0), sms: done.reduce((s, d) => s + d.sms, 0) });
}
