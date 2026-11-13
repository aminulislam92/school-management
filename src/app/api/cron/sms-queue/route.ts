// POST /api/cron/sms-queue — run EVERY MINUTE by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/sms-queue
// Sends queued SMS through the provider, hands them to the gateway phones, or keeps them for
// the morning (src/server/sms/runner.ts). Safe to run often and twice at once.
// First it asks the gateway service which phones are alive and what happened to the messages
// they hold (gateway-poll.ts): that works even when the service's webhook can't reach us.
import { isCronRequest } from "@/server/cron-auth";
import { pollGatewayMessages, syncGatewayDevices } from "@/server/sms/gateway-poll";
import { runSmsQueue } from "@/server/sms/runner";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const phones = await syncGatewayDevices();
  const polled = await pollGatewayMessages(now);
  return Response.json({ ok: true, ...(await runSmsQueue(now)), phonesOk: phones.ok, statusChecked: polled.checked, statusChanged: polled.changed });
}
