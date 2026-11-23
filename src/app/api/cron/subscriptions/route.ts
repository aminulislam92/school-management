// POST /api/cron/subscriptions — run every day (e.g. at 00:15 Dhaka time) by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/subscriptions
// Ended → GRACE (7 days) → SUSPENDED (view-only), and the admins' reminder SMS, once each
// (src/server/super/subscription-job.ts); and schools low on SMS credits get one reminder
// per top-up (src/server/sms/low-credit-job.ts); and the bell's notifications older than 90 days go
// (T14.1, src/server/notifications/notify.ts). Safe to run more than once a day.
import { isCronRequest } from "@/server/cron-auth";
import { purgeOldNotifications } from "@/server/notifications/notify";
import { runLowCreditReminders } from "@/server/sms/low-credit-job";
import { runSubscriptionJob } from "@/server/super/subscription-job";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const subscriptions = await runSubscriptionJob(now);
  const lowCredits = await runLowCreditReminders(now);
  const notificationsPurged = await purgeOldNotifications(now);
  return Response.json({ ok: true, ...subscriptions, lowCredits, notificationsPurged });
}
