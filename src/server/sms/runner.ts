// The SMS queue runner (T5.4, T5.6), called every minute by /api/cron/sms-queue. A system job:
// plain `db`, every school's messages. Each run:
//   1. tidy up   provider: SENDING for 10+ minutes (a crashed run) → QUEUED again;
//                phones: handed over but no "sent" report within the phone's TTL (+5 min) →
//                the phone dropped it (drivers/gateway.ts) → QUEUED again, routed anew
//                (urgent ones can then go by the provider)
//   2. route     every due QUEUED message, oldest first (schedule.ts):
//                  phones   a SIM is picked (sim-picker.ts: daily limit 190 in parts, per
//                           minute, the recipient's operator first, least used) and the message
//                           handed to its phone → SENDING; the webhook later says sent / failed
//                  provider sent now
//                  wait     sendAfter = 09:00 (this morning or tomorrow) — never at night
//                Handing to a phone fails (gateway down) → the provider at once if allowed.
//   3. results   provider sent: SENT, the cost written down (profit report). Failed: tried
//                again in 1, 5, 15 minutes; after MAX_ATTEMPTS, or a failure that will never
//                work, FAILED for good and the school's credits given back.
// Two runs at once can't send one message twice: a message is taken with a guarded update
// (QUEUED → SENDING only if it is still QUEUED).
import "server-only";
import type { SimOperator, SmsPurpose } from "@prisma/client";
import { dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { driverOrder, MAX_ATTEMPTS, retryDelayMinutes, type SendResult } from "./adapter";
import { sendViaGateway, TTL_SECONDS } from "./drivers/gateway";
import { sendViaProvider, type ProviderSend } from "./drivers/provider-api";
import { refundSms } from "./queue";
import { smsRouting } from "./routing";
import { routeMessage } from "./schedule";
import { pickSim, type SimState } from "./sim-picker";

/** How many messages one run looks at (the next run, a minute later, takes the rest). */
export const RUN_LIMIT = 300;
/** A phone that hasn't been heard from (system:ping, a report) for this long counts as offline. */
export const ONLINE_MS = 5 * 60_000;
const STUCK_SENDING_MS = 10 * 60_000;
const PHONE_GAVE_UP_MS = (TTL_SECONDS + 5 * 60) * 1000;

type Msg = { id: number; to: string; body: string; parts: number; purpose: SmsPurpose };
type ProviderSendFn = (msg: Msg) => Promise<ProviderSend>;
type GatewaySendFn = (msg: Msg, phone: { externalId: string; slot: number }) => Promise<SendResult>;
export type RunReport = { sent: number; toPhones: number; waiting: number; retry: number; failed: number; tidied: number };

export type PhoneSim = SimState & { slot: number; deviceId: number; externalId: string };

/** The SIMs that can send now, with what each sent (or holds) today and in the last minute. */
export async function phoneSims(now: Date, deviceIds?: number[]): Promise<PhoneSim[]> {
  const since = dhakaDayStart(toDhakaYmd(now));
  const sims = await db.smsGatewaySim.findMany({
    where: {
      isActive: true, OR: [{ pausedUntil: null }, { pausedUntil: { lt: now } }],
      device: { isActive: true, lastSeenAt: { gte: new Date(now.getTime() - ONLINE_MS) }, ...(deviceIds ? { id: { in: deviceIds } } : {}) },
    },
    select: { id: true, slot: true, operator: true, dailyLimit: true, perMinute: true, device: { select: { id: true, externalId: true } } },
  });
  if (sims.length === 0) return [];
  const ids = sims.map((s) => s.id);
  const [today, minute] = await Promise.all([
    // sent today, plus what the phones still hold (SENDING): both use up today's limit
    db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: ids }, OR: [{ sentAt: { gte: since } }, { status: "SENDING", driver: "MOBILE_GATEWAY" }] }, _sum: { parts: true } }),
    db.smsMessage.groupBy({ by: ["simId"], where: { simId: { in: ids }, driver: "MOBILE_GATEWAY", sendAfter: { gte: new Date(now.getTime() - 60_000) } }, _count: { _all: true } }),
  ]);
  return sims.map((s) => ({
    id: s.id, slot: s.slot, operator: s.operator as SimOperator, dailyLimit: s.dailyLimit, perMinute: s.perMinute,
    deviceId: s.device.id, externalId: s.device.externalId,
    sentToday: today.find((x) => x.simId === s.id)?._sum.parts ?? 0,
    lastMinute: minute.find((x) => x.simId === s.id)?._count._all ?? 0,
  }));
}

const roomOf = (sims: readonly PhoneSim[]) => sims.reduce((t, s) => t + Math.max(0, s.dailyLimit - s.sentToday), 0);

/**
 * `only`: just these messages, right now (a login code can't wait for the next minute's run); no tidying.
 * `scope` (tests): only these schools' messages and these gateway phones — a developer's database
 * may hold other queued messages and real phones, which the test must not count or use.
 */
export async function runSmsQueue(
  now = new Date(),
  { send = ((m) => sendViaProvider(m)) as ProviderSendFn, sendToPhone = ((m, p) => sendViaGateway(m, p)) as GatewaySendFn, only, scope }: {
    send?: ProviderSendFn; sendToPhone?: GatewaySendFn; only?: number[]; scope?: { schoolIds: number[]; deviceIds: number[] };
  } = {},
): Promise<RunReport> {
  const mine = scope ? { schoolId: { in: scope.schoolIds } } : {};
  const report: RunReport = { sent: 0, toPhones: 0, waiting: 0, retry: 0, failed: 0, tidied: 0 };
  const back = { status: "QUEUED" as const, driver: null, simId: null, deviceId: null, externalId: null };

  // 1. tidy up (`sendAfter` holds the moment a message was taken / handed to a phone)
  if (!only) {
    report.tidied += (await db.smsMessage.updateMany({ where: { ...mine, status: "SENDING", driver: "PROVIDER_API", sendAfter: { lt: new Date(now.getTime() - STUCK_SENDING_MS) } }, data: back })).count;
    report.tidied += (await db.smsMessage.updateMany({ where: { ...mine, status: "SENDING", driver: "MOBILE_GATEWAY", sentAt: null, sendAfter: { lt: new Date(now.getTime() - PHONE_GAVE_UP_MS) } }, data: { ...back, sendAfter: null } })).count;
  }

  // T22.2: a school made a demo after its messages were queued — they never go out
  report.tidied += (await db.smsMessage.updateMany({ where: { ...mine, status: "QUEUED", school: { isDemo: true } }, data: { status: "CANCELLED", error: "demo" } })).count;

  // 2. route
  const [routing, due] = await Promise.all([
    smsRouting(),
    db.smsMessage.findMany({
      where: { ...mine, status: "QUEUED", OR: [{ sendAfter: null }, { sendAfter: { lte: now } }], ...(only ? { id: { in: only } } : {}) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: RUN_LIMIT,
      select: { id: true, schoolId: true, to: true, body: true, parts: true, purpose: true, attempts: true },
    }),
  ]);
  const sims = due.length ? await phoneSims(now, scope?.deviceIds) : [];

  const failed = async (m: (typeof due)[number], attempts: number, r: { error: string; retry: boolean }) => {
    if (r.retry && attempts < MAX_ATTEMPTS) {
      await db.smsMessage.update({ where: { id: m.id }, data: { ...back, sendAfter: new Date(now.getTime() + retryDelayMinutes(attempts) * 60_000), error: r.error } });
      report.retry++;
    } else {
      await db.smsMessage.update({ where: { id: m.id }, data: { status: "FAILED", error: r.error } });
      await refundSms(forSchool(m.schoolId), m.schoolId, m.id);
      report.failed++;
    }
  };

  for (const m of due) {
    const order = driverOrder(routing, m.purpose);
    let route = routeMessage(order, m.parts, roomOf(sims), now);
    let attempts = m.attempts;

    if (route.to === "gateway") {
      const sim = pickSim(sims, m.to, m.parts) as PhoneSim | null;
      if (!sim) {
        // room today but no single SIM free right now (per-minute limits): next minute — or,
        // when no SIM can take this many parts, as if there were no room
        if (sims.some((s) => s.sentToday + m.parts <= s.dailyLimit)) continue;
        route = routeMessage(order, m.parts, 0, now);
      } else {
        const taken = await db.smsMessage.updateMany({
          where: { id: m.id, status: "QUEUED" },
          data: { status: "SENDING", driver: "MOBILE_GATEWAY", simId: sim.id, deviceId: sim.deviceId, attempts: { increment: 1 }, sendAfter: now },
        });
        if (!taken.count) continue;
        attempts++;
        sim.sentToday += m.parts;
        sim.lastMinute++;
        const r = await sendToPhone(m, { externalId: sim.externalId, slot: sim.slot });
        if (r.ok) {
          await db.smsMessage.update({ where: { id: m.id }, data: { externalId: r.externalId, error: null } });
          report.toPhones++;
          continue;
        }
        sim.sentToday -= m.parts;
        await db.smsMessage.update({ where: { id: m.id }, data: { ...back, error: r.error } });
        if (!order.includes("PROVIDER_API")) {
          await failed(m, attempts, r);
          continue;
        }
        route = { to: "provider" }; // the gateway is down: urgent ones go the other way now
      }
    }
    if (route.to === "wait") {
      await db.smsMessage.updateMany({ where: { id: m.id, status: "QUEUED" }, data: { sendAfter: route.until } });
      report.waiting++;
      continue;
    }
    if (route.to !== "provider") continue;

    // 3. provider: take it (only one run can), send, write down what happened
    const taken = await db.smsMessage.updateMany({ where: { id: m.id, status: "QUEUED" }, data: { status: "SENDING", driver: "PROVIDER_API", attempts: { increment: 1 }, sendAfter: now } });
    if (!taken.count) continue;
    attempts++;
    const r = await send(m);
    if (r.ok) {
      await db.smsMessage.update({
        where: { id: m.id },
        data: { status: r.status === "DELIVERED" ? "DELIVERED" : "SENT", sentAt: now, providerConfigId: r.providerConfigId, externalId: r.externalId, costPaisa: r.costPaisa, error: null },
      });
      report.sent++;
    } else await failed(m, attempts, r);
  }
  return report;
}
