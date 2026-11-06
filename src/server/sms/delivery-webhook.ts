// What a provider says about messages it sent (T5.5): GET or POST /api/sms/webhook/[providerKey]
// ?token=…  A system job: plain `db`. Each report finds its message by the provider account
// and the id the provider gave when sending (SmsMessage.externalId):
//   DELIVERED   SENT → DELIVERED, deliveredAt
//   FAILED      SENT → FAILED, the operator's reason in `error`. The credits are NOT given
//               back: the operator accepted the SMS and the provider charged for it (phone
//               off for days, a number that no longer exists) — the same as any bulk-SMS
//               company in Bangladesh. The cost stays in the profit report.
//   PENDING     nothing yet ("submitted", "ACCEPTD")
// A report for a message already DELIVERED or FAILED changes nothing, so a provider that
// sends the same report twice (or out of order) does no harm.
import "server-only";
import { db } from "@/lib/db";
import type { DeliveryReport } from "./delivery";

export type DeliveryOutcome = { delivered: number; failed: number; pending: number; unknown: number };

export async function handleDeliveryReports(providerConfigId: number, reports: readonly DeliveryReport[], now = new Date()): Promise<DeliveryOutcome> {
  const out: DeliveryOutcome = { delivered: 0, failed: 0, pending: 0, unknown: 0 };
  for (const r of reports) {
    if (r.state === "PENDING") {
      out.pending++;
      continue;
    }
    const where = { providerConfigId, externalId: r.externalId, driver: "PROVIDER_API" as const, status: { in: ["SENDING" as const, "SENT" as const] } };
    const n =
      r.state === "DELIVERED"
        ? await db.smsMessage.updateMany({ where, data: { status: "DELIVERED", deliveredAt: now } })
        : await db.smsMessage.updateMany({ where, data: { status: "FAILED", error: `not delivered: ${r.detail}`.slice(0, 500) } });
    if (n.count === 0) out.unknown++;
    else if (r.state === "DELIVERED") out.delivered++;
    else out.failed++;
  }
  return out;
}
