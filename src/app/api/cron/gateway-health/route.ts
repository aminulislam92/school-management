// POST /api/cron/gateway-health — run every 5 minutes by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/gateway-health
// Alerts the super admin by SMS when a gateway phone goes offline or a SIM starts resting
// (src/server/sms/gateway-health.ts). Safe to run often: one alert per problem.
import { isCronRequest } from "@/server/cron-auth";
import { runGatewayHealth } from "@/server/sms/gateway-health";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ok: true, ...(await runGatewayHealth()) });
}
