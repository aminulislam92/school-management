// POST /api/cron/storage — run every day at 07:00 Dhaka time by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/storage
// Schools whose files reached 80% / 100% of their plan's storage: the admins' bell, once per step
// and limit (T18.2, src/server/files/quota.ts) — also after the super admin lowers a limit.
// Safe to run more than once a day.
import { isCronRequest } from "@/server/cron-auth";
import { runStorageAlerts } from "@/server/files/quota";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const report = await runStorageAlerts();
  return Response.json({ ok: true, told: report.schools.reduce((s, r) => s + r.told, 0), schools: report.schools });
}
