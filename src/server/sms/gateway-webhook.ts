// What the gateway service tells us (T5.6): POST /api/sms/gateway/[token]. A system job:
// plain `db`. Every call is signed by the service (Settings → Webhooks → Signing key):
//   X-Signature = hex HMAC-SHA256(raw body + X-Timestamp), X-Timestamp within ±5 minutes.
// Events:
//   sms:sent       SENT, sentAt, the SIM's cost written down; the SIM's failure streak reset
//   sms:delivered  DELIVERED
//   sms:failed     the SIM's failure streak +1 (3 in a row → it rests an hour: maybe blocked);
//                  the message is routed again (urgent → maybe the provider) or, after
//                  MAX_ATTEMPTS, FAILED and the school's credits given back
//   system:ping    the phone is alive (lastSeenAt) — every event counts as a sign of life
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { MAX_ATTEMPTS } from "./adapter";
import { refundSms } from "./queue";
import { PAUSE_AFTER_FAILS, PAUSE_MINUTES } from "./sim-picker";

export function validSignature(raw: string, timestamp: string | null, signature: string | null, key: string, now = new Date()): boolean {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > 300) return false;
  const want = createHmac("sha256", key).update(raw + timestamp).digest();
  const got = Buffer.from(signature, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

type Envelope = { deviceId?: string; event?: string; payload?: Record<string, unknown> };
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : null);
const when = (v: unknown, now: Date) => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(+d) ? d : now;
};

export type WebhookOutcome = "sent" | "delivered" | "failed" | "ping" | "ignored";

/** `alive: false` when we asked the service ourselves (gateway-poll.ts): not a sign of life now. */
export async function handleGatewayEvent(e: Envelope, now = new Date(), { alive = true } = {}): Promise<WebhookOutcome> {
  const device = e.deviceId ? await db.smsGatewayDevice.findUnique({ where: { externalId: e.deviceId }, select: { id: true } }) : null;
  if (!device) return "ignored"; // a phone we don't know
  if (alive) await db.smsGatewayDevice.update({ where: { id: device.id }, data: { lastSeenAt: now } });
  if (e.event === "system:ping") return "ping";

  const messageId = str(e.payload?.messageId);
  if (!messageId) return "ignored";
  const m = await db.smsMessage.findFirst({
    where: { externalId: messageId, driver: "MOBILE_GATEWAY", deviceId: device.id },
    select: { id: true, schoolId: true, status: true, parts: true, attempts: true, simId: true, sim: { select: { costPaisa: true } } },
  });
  if (!m) return "ignored";

  if (e.event === "sms:sent") {
    await db.$transaction([
      db.smsMessage.updateMany({ where: { id: m.id, status: "SENDING" }, data: { status: "SENT", sentAt: when(e.payload?.sentAt, now), costPaisa: (m.sim?.costPaisa ?? 0) * m.parts, error: null } }),
      ...(m.simId ? [db.smsGatewaySim.update({ where: { id: m.simId }, data: { failStreak: 0 } })] : []),
    ]);
    return "sent";
  }
  if (e.event === "sms:delivered") {
    await db.smsMessage.updateMany({ where: { id: m.id, status: { in: ["SENDING", "SENT"] } }, data: { status: "DELIVERED", deliveredAt: when(e.payload?.deliveredAt, now), sentAt: m.status === "SENDING" ? now : undefined } });
    return "delivered";
  }
  if (e.event === "sms:failed") {
    if (m.status !== "SENDING") return "ignored";
    const reason = (str(e.payload?.reason) ?? "failed on the phone").slice(0, 500);
    if (m.simId) {
      const sim = await db.smsGatewaySim.update({ where: { id: m.simId }, data: { failStreak: { increment: 1 } }, select: { failStreak: true } });
      if (sim.failStreak >= PAUSE_AFTER_FAILS) await db.smsGatewaySim.update({ where: { id: m.simId }, data: { pausedUntil: new Date(now.getTime() + PAUSE_MINUTES * 60_000), failStreak: 0 } });
    }
    if (m.attempts >= MAX_ATTEMPTS) {
      await db.smsMessage.update({ where: { id: m.id }, data: { status: "FAILED", error: reason } });
      await refundSms(forSchool(m.schoolId), m.schoolId, m.id);
    } else {
      // routed again by the next run (another SIM, or the provider for urgent ones)
      await db.smsMessage.update({ where: { id: m.id }, data: { status: "QUEUED", driver: null, simId: null, deviceId: null, externalId: null, sendAfter: null, error: reason } });
    }
    return "failed";
  }
  return "ignored";
}
