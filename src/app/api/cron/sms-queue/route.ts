// POST /api/cron/sms-queue — run EVERY MINUTE by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/sms-queue
// Sends queued SMS through the provider, hands them to the gateway phones, or keeps them for
// the morning (src/server/sms/runner.ts). Safe to run often and twice at once.
import { isCronRequest } from "@/server/cron-auth";
import { runSmsQueue } from "@/server/sms/runner";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ok: true, ...(await runSmsQueue()) });
}
