// The SMS queue runner (T5.4), called every minute by /api/cron/sms-queue. A system job: plain
// `db`, every school's messages. Each run:
//   1. tidy up   SENDING for more than 10 minutes (a crashed run) → back to QUEUED;
//                handed to the phones but not pulled within 15 minutes (phone offline) →
//                routed again (urgent ones can then fall back to the provider)
//   2. route     every due QUEUED message not yet handed to a phone, oldest first:
//                  phones  → driver MOBILE_GATEWAY, stays QUEUED; a phone pulls it (T5.6)
//                  provider → sent now
//                  wait    → sendAfter = 09:00 tomorrow (or this morning) — never at night
//                room on the phones = today's SIM limits − parts sent today − parts still
//                held by phones (schedule.ts)
//   3. provider  sent: SENT, the cost written down (profit report). Failed: tried again in
//                1, 5, 15 minutes; after MAX_ATTEMPTS, or a failure that will never work,
//                FAILED for good and the school's credits given back.
// Two runs at once can't send one message twice: a message is taken with a guarded update
// (QUEUED → SENDING only if it is still QUEUED).
import "server-only";
import type { SmsPurpose } from "@prisma/client";
import { dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { driverOrder, MAX_ATTEMPTS, retryDelayMinutes } from "./adapter";
import { sendViaProvider, type ProviderSend } from "./drivers/provider-api";
import { refundSms } from "./queue";
import { smsRouting } from "./routing";
import { gatewayRoom, routeMessage } from "./schedule";

/** How many messages one run looks at (the next run, a minute later, takes the rest). */
export const RUN_LIMIT = 300;
/** A phone that hasn't called in for this long counts as offline. */
export const ONLINE_MS = 2 * 60_000;
const STUCK_SENDING_MS = 10 * 60_000;
const UNPULLED_MS = 15 * 60_000;

type Send = (msg: { id: number; to: string; body: string; parts: number; purpose: SmsPurpose }) => Promise<ProviderSend>;
export type RunReport = { sent: number; toPhones: number; waiting: number; retry: number; failed: number; tidied: number };

/** SIM parts free today for the phones (only SIMs that can send: active, not paused, phone online). */
export async function phoneRoom(now: Date) {
  const since = dhakaDayStart(toDhakaYmd(now));
  const sims = await db.smsGatewaySim.findMany({
    where: { isActive: true, OR: [{ pausedUntil: null }, { pausedUntil: { lt: now } }], device: { isActive: true, lastSeenAt: { gte: new Date(now.getTime() - ONLINE_MS) } } },
    select: { id: true, dailyLimit: true },
  });
  const sent = sims.length
    ? await db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: sims.map((s) => s.id) }, sentAt: { gte: since } }, _sum: { parts: true } })
    : [];
  const pending = await db.smsMessage.aggregate({ where: { status: { in: ["QUEUED", "SENDING"] }, driver: "MOBILE_GATEWAY" }, _sum: { parts: true } });
  return gatewayRoom(
    sims.map((s) => ({ dailyLimit: s.dailyLimit, sentToday: sent.find((x) => x.simId === s.id)?._sum.parts ?? 0 })),
    pending._sum.parts ?? 0,
  );
}

export async function runSmsQueue(now = new Date(), { send = ((m) => sendViaProvider(m)) as Send } = {}): Promise<RunReport> {
  const report: RunReport = { sent: 0, toPhones: 0, waiting: 0, retry: 0, failed: 0, tidied: 0 };

  // 1. tidy up
  // (`sendAfter` holds the moment a message was taken / handed to the phones.)
  report.tidied += (await db.smsMessage.updateMany({ where: { status: "SENDING", driver: "PROVIDER_API", sendAfter: { lt: new Date(now.getTime() - STUCK_SENDING_MS) } }, data: { status: "QUEUED", driver: null } })).count;
  report.tidied += (await db.smsMessage.updateMany({ where: { status: "QUEUED", driver: "MOBILE_GATEWAY", sendAfter: { lt: new Date(now.getTime() - UNPULLED_MS) } }, data: { driver: null, sendAfter: null } })).count;

  // 2. route
  const [routing, due] = await Promise.all([
    smsRouting(),
    db.smsMessage.findMany({
      where: { status: "QUEUED", driver: null, OR: [{ sendAfter: null }, { sendAfter: { lte: now } }] },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: RUN_LIMIT,
      select: { id: true, schoolId: true, to: true, body: true, parts: true, purpose: true, attempts: true },
    }),
  ]);
  let room = due.length ? await phoneRoom(now) : 0;

  for (const m of due) {
    const route = routeMessage(driverOrder(routing, m.purpose), m.parts, room, now);
    if (route.to === "gateway") {
      const n = await db.smsMessage.updateMany({ where: { id: m.id, status: "QUEUED", driver: null }, data: { driver: "MOBILE_GATEWAY", sendAfter: now } });
      if (n.count) {
        room -= m.parts;
        report.toPhones++;
      }
      continue;
    }
    if (route.to === "wait") {
      await db.smsMessage.updateMany({ where: { id: m.id, status: "QUEUED", driver: null }, data: { sendAfter: route.until } });
      report.waiting++;
      continue;
    }

    // 3. provider: take it (only one run can), send, write down what happened
    const taken = await db.smsMessage.updateMany({ where: { id: m.id, status: "QUEUED", driver: null }, data: { status: "SENDING", driver: "PROVIDER_API", attempts: { increment: 1 }, sendAfter: now } });
    if (!taken.count) continue;
    const attempts = m.attempts + 1;
    const r = await send({ id: m.id, to: m.to, body: m.body, parts: m.parts, purpose: m.purpose });
    if (r.ok) {
      await db.smsMessage.update({
        where: { id: m.id },
        data: { status: r.status === "DELIVERED" ? "DELIVERED" : "SENT", sentAt: now, providerConfigId: r.providerConfigId, externalId: r.externalId, costPaisa: r.costPaisa, error: null },
      });
      report.sent++;
    } else if (r.retry && attempts < MAX_ATTEMPTS) {
      await db.smsMessage.update({ where: { id: m.id }, data: { status: "QUEUED", driver: null, sendAfter: new Date(now.getTime() + retryDelayMinutes(attempts) * 60_000), error: r.error } });
      report.retry++;
    } else {
      await db.smsMessage.update({ where: { id: m.id }, data: { status: "FAILED", error: r.error } });
      await refundSms(forSchool(m.schoolId), m.schoolId, m.id);
      report.failed++;
    }
  }
  return report;
}
