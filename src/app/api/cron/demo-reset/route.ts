// POST /api/cron/demo-reset — run every 5 minutes by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/demo-reset
// Demo schools whose automatic reset is due (T22.6, src/server/demo/demo-schedule.ts): wiped back
// to their structure and filled again — only schools marked as demo schools. Safe to run twice.
import { isCronRequest } from "@/server/cron-auth";
import { runDueDemoResets } from "@/server/demo/demo-schedule";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const done = await runDueDemoResets();
  return Response.json({ ok: true, reset: done.length, failed: done.filter((d) => !d.ok).length, schools: done.map((d) => ({ schoolId: d.schoolId, ok: d.ok })) });
}
