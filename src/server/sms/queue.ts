// Putting SMS in the queue (US-8.2). Everything that sends an SMS — absence, receipt, result,
// bulk, OTP — calls `enqueueSms`; the queue runner (T5.4) does the sending. Always with `sdb`.
//   numbers    normalised to 01XXXXXXXXX (+880…, spaces, Bangla digits are fine); a number that
//              isn't a Bangladeshi mobile is skipped and reported, never queued
//   parts      counted here (parts.ts), stored on the message
//   credits    one per SMS part, whichever way it goes (the platform's provider or its phones),
//              taken in the SAME transaction as the queueing. Not enough for ALL of them →
//              nothing is queued (a bulk send never goes half out). The credits taken are
//              stored on each message, so the runner can give them back if it fails for good.
//   balance    SchoolSetting.smsCreditBalance is the running total of SmsCreditTransaction;
//              taken with a guarded update ("only if the balance is still enough"), so two
//              sends at the same moment can't both spend the same credits.
import "server-only";
import type { SmsPurpose } from "@prisma/client";
import { normalizeBdPhone } from "@/lib/bangla";
import type { SchoolDb } from "@/server/db/school-db";
import { DEMO_REFUSAL, isDemoSchool } from "@/server/demo/demo-guard";
import { creditsFor, driverOrder } from "./adapter";
import { smsRouting } from "./routing";
import { MAX_PARTS, smsParts } from "./parts";

/** One call queues at most this many messages (a whole school's guardians fit). */
export const MAX_BATCH = 5000;

/** `refKey`: what the message is about ("absent:12:2026-11-06"), so it can be found and taken back. */
export type SmsItem = { to: string; body: string; refKey?: string };
export type Skipped = { to: string; reason: "phone" | "empty" | "tooLong" | "duplicate" };
export type EnqueueResult =
  | { ok: true; queued: number; credits: number; parts: number; skipped: Skipped[] }
  | { ok: false; error: "credits"; needed: number; balance: number; skipped: Skipped[] }
  | { ok: false; error: "nothing" | "tooMany"; skipped: Skipped[] };

/** What a send would cost, without queueing — for the preview on the bulk page. */
export async function planSms(sdb: SchoolDb, items: readonly SmsItem[], purpose: SmsPurpose) {
  const [setting, routing] = await Promise.all([sdb.schoolSetting.findFirstOrThrow({ select: { smsCreditBalance: true } }), smsRouting()]);
  const first = driverOrder(routing, purpose)[0];
  const seen = new Set<string>();
  const skipped: Skipped[] = [];
  const ok: { to: string; body: string; parts: number; credits: number; refKey: string | null }[] = [];
  for (const it of items) {
    const to = normalizeBdPhone(it.to);
    const body = it.body.trim();
    if (!to) skipped.push({ to: it.to, reason: "phone" });
    else if (!body) skipped.push({ to, reason: "empty" });
    else {
      const parts = smsParts(body).parts;
      // The same text to the same number twice in one send (two children, one guardian) → once.
      const key = `${to}\n${body}`;
      if (parts > MAX_PARTS) skipped.push({ to, reason: "tooLong" });
      else if (seen.has(key)) skipped.push({ to, reason: "duplicate" });
      else {
        seen.add(key);
        ok.push({ to, body, parts, credits: creditsFor(parts), refKey: it.refKey ?? null });
      }
    }
  }
  return {
    driver: first,
    messages: ok,
    skipped,
    parts: ok.reduce((s, m) => s + m.parts, 0),
    credits: ok.reduce((s, m) => s + m.credits, 0),
    balance: setting.smsCreditBalance,
  };
}

/** `sendAfter`: not before then (an absence SMS waits a few minutes for corrections; a scheduled result waits for its time). */
export async function enqueueSms(sdb: SchoolDb, schoolId: number, items: readonly SmsItem[], purpose: SmsPurpose, opts: { sendAfter?: Date } = {}): Promise<EnqueueResult> {
  if (items.length > MAX_BATCH) return { ok: false, error: "tooMany", skipped: [] };
  const plan = await planSms(sdb, items, purpose);
  if (plan.messages.length === 0) return { ok: false, error: "nothing", skipped: plan.skipped };
  // T22.2: a demo school never sends — the messages are in the log as cancelled, no credits used
  if (await isDemoSchool(sdb)) {
    const n = await sdb.smsMessage.createMany({ data: plan.messages.map((m) => ({ schoolId, to: m.to, body: m.body, parts: m.parts, credits: 0, purpose, refKey: m.refKey, status: "CANCELLED" as const, error: DEMO_REFUSAL })) });
    return { ok: true, queued: n.count, credits: 0, parts: plan.parts, skipped: plan.skipped };
  }
  if (plan.credits > plan.balance) return { ok: false, error: "credits", needed: plan.credits, balance: plan.balance, skipped: plan.skipped };

  try {
    const queued = await sdb.$transaction(async (tx) => {
      if (plan.credits > 0) {
        const n = await tx.schoolSetting.updateMany({ where: { schoolId, smsCreditBalance: { gte: plan.credits } }, data: { smsCreditBalance: { decrement: plan.credits } } });
        if (n.count !== 1) throw new NotEnough(); // spent by another send a moment ago
        await tx.smsCreditTransaction.create({ data: { schoolId, type: "USAGE", credits: -plan.credits, note: `${purpose} × ${plan.messages.length}` } });
      }
      let queued = 0;
      for (let i = 0; i < plan.messages.length; i += 500) {
        const chunk = plan.messages.slice(i, i + 500);
        queued += (await tx.smsMessage.createMany({ data: chunk.map((m) => ({ schoolId, to: m.to, body: m.body, parts: m.parts, credits: m.credits, purpose, refKey: m.refKey, sendAfter: opts.sendAfter ?? null })) })).count;
      }
      return queued;
    });
    return { ok: true, queued, credits: plan.credits, parts: plan.parts, skipped: plan.skipped };
  } catch (e) {
    if (!(e instanceof NotEnough)) throw e;
    const now = await sdb.schoolSetting.findFirstOrThrow({ select: { smsCreditBalance: true } });
    return { ok: false, error: "credits", needed: plan.credits, balance: now.smsCreditBalance, skipped: plan.skipped };
  }
}
class NotEnough extends Error {}

/**
 * Add or take credits by hand (a purchase, a correction) — the balance and its history
 * always change together. `credits` positive adds, negative takes (never below 0).
 */
export async function changeCredits(sdb: SchoolDb, schoolId: number, credits: number, type: "PURCHASE" | "ADJUSTMENT", note: string | null, amount?: string): Promise<{ ok: true; balance: number } | { ok: false; error: "zero" | "below" }> {
  if (!Number.isInteger(credits) || credits === 0) return { ok: false, error: "zero" };
  return sdb.$transaction(async (tx) => {
    const n = await tx.schoolSetting.updateMany({
      where: { schoolId, ...(credits < 0 ? { smsCreditBalance: { gte: -credits } } : {}) },
      data: { smsCreditBalance: { increment: credits } },
    });
    if (n.count !== 1) return { ok: false as const, error: "below" as const };
    await tx.smsCreditTransaction.create({ data: { schoolId, type, credits, note, amount } });
    const s = await tx.schoolSetting.findFirstOrThrow({ where: { schoolId }, select: { smsCreditBalance: true } });
    return { ok: true as const, balance: s.smsCreditBalance };
  });
}

/** Give back what a message was charged (it failed for good). Once only: the message's credits go to 0. */
export async function refundSms(sdb: SchoolDb, schoolId: number, messageId: number, why = "failed"): Promise<number> {
  return sdb.$transaction(async (tx) => {
    const m = await tx.smsMessage.findFirst({ where: { id: messageId, schoolId, credits: { gt: 0 } }, select: { credits: true } });
    if (!m) return 0;
    const n = await tx.smsMessage.updateMany({ where: { id: messageId, credits: m.credits }, data: { credits: 0 } });
    if (n.count !== 1) return 0;
    await tx.schoolSetting.updateMany({ where: { schoolId }, data: { smsCreditBalance: { increment: m.credits } } });
    await tx.smsCreditTransaction.create({ data: { schoolId, type: "ADJUSTMENT", credits: m.credits, note: `refund: SMS #${messageId} ${why}` } });
    return m.credits;
  });
}

/**
 * Take back messages that haven't gone out yet (still QUEUED): CANCELLED, credits given back.
 * `refKeys` exact, or every key starting with `prefix` ("result:12:"). Returns how many.
 */
export async function cancelSms(sdb: SchoolDb, schoolId: number, by: { refKeys: readonly string[] } | { prefix: string }, why: string): Promise<number> {
  const refKey = "prefix" in by ? { startsWith: by.prefix } : { in: [...by.refKeys] };
  if ("refKeys" in by && by.refKeys.length === 0) return 0;
  const rows = await sdb.smsMessage.findMany({ where: { refKey, status: "QUEUED" }, select: { id: true } });
  let n = 0;
  for (const r of rows) {
    // guarded: the runner may be taking it this very moment
    const c = await sdb.smsMessage.updateMany({ where: { id: r.id, status: "QUEUED" }, data: { status: "CANCELLED", error: why.slice(0, 200) } });
    if (c.count !== 1) continue;
    await refundSms(sdb, schoolId, r.id, "cancelled");
    n++;
  }
  return n;
}
