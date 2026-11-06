// POST /api/cron/subscriptions — run every day (e.g. at 00:15 Dhaka time) by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/subscriptions
// Ended → GRACE (7 days) → SUSPENDED (view-only), and the admins' reminder SMS, once each
// (src/server/super/subscription-job.ts). Safe to run more than once a day.
import { isCronRequest } from "@/server/cron-auth";
import { runSubscriptionJob } from "@/server/super/subscription-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ok: true, ...(await runSubscriptionJob()) });
}
