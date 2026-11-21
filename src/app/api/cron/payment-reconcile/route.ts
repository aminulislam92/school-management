// POST /api/cron/payment-reconcile — run every 15 minutes by the server's scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourapp.com/api/cron/payment-reconcile
// Asks the Sonali Payment Gateway again about tries whose payer never came back
// (src/server/admission/spg-reconcile.ts). Safe to run any number of times.
import { isCronRequest } from "@/server/cron-auth";
import { reconcileSpg } from "@/server/admission/spg-reconcile";

export async function POST(request: Request) {
  if (!isCronRequest(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ ok: true, ...(await reconcileSpg()) });
}
