// Setting SMS credits to zero (SUPER_ADMIN): one school from its page, or every real school at
// once from /super/sms. Plain `db`: the super admin's own tool, across schools.
//   - messages still waiting (QUEUED) are CANCELLED and keep no credits, so nothing comes back
//     later: the balance really stays 0. SENDING ones are left alone (the gateway has them; if
//     one fails for good its credits come back as before).
//   - the balance goes to 0 through an ADJUSTMENT row of minus what was there: the history is
//     never deleted, the report shows it as a correction.
//   - demo schools are never touched (they send no real SMS).
// A school already at 0 with nothing waiting gets no row and no audit line.
import "server-only";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";

export const ZERO_NOTE = "zeroed by the super admin";
export const ZERO_WORD = "RESET";

export type ZeroResult = { schoolId: number; took: number; cancelled: number };

/** What zeroing would do: per school, or (no id) across every real school. */
export async function zeroPreview(schoolId?: number) {
  const schools = { isDemo: false, ...(schoolId ? { id: schoolId } : {}) };
  const [balances, waiting] = await Promise.all([
    db.schoolSetting.findMany({ where: { school: schools, smsCreditBalance: { gt: 0 } }, select: { smsCreditBalance: true } }),
    db.smsMessage.groupBy({ by: ["status"], where: { school: schools, status: { in: ["QUEUED", "SENDING"] } }, _count: { _all: true } }),
  ]);
  const count = (s: string) => waiting.find((w) => w.status === s)?._count._all ?? 0;
  return {
    schools: balances.length,
    credits: balances.reduce((n, b) => n + b.smsCreditBalance, 0),
    queued: count("QUEUED"),
    sending: count("SENDING"),
  };
}

/** The real schools that have something to zero. */
export async function zeroTargets(): Promise<number[]> {
  const rows = await db.school.findMany({
    where: { isDemo: false, OR: [{ setting: { smsCreditBalance: { gt: 0 } } }, { smsMessages: { some: { status: "QUEUED" } } }] },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => r.id);
}

/** One school's credits to 0, its waiting messages cancelled. Refuses a demo school. */
export async function zeroSchoolCredits(schoolId: number, actorId: number, tries = 3): Promise<{ ok: true; result: ZeroResult } | { ok: false; error: "notFound" | "demo" | "busy" }> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true } });
  if (!school) return { ok: false, error: "notFound" };
  if (school.isDemo) return { ok: false, error: "demo" };

  const result = await db.$transaction(async (tx) => {
    // only those still waiting: one the queue job took a moment ago is SENDING and stays
    const cancelled = (await tx.smsMessage.updateMany({
      where: { schoolId, status: "QUEUED" },
      data: { status: "CANCELLED", credits: 0, error: ZERO_NOTE },
    })).count;
    const s = await tx.schoolSetting.findUnique({ where: { schoolId }, select: { smsCreditBalance: true } });
    const took = Math.max(0, s?.smsCreditBalance ?? 0);
    if (took > 0) {
      // the exact balance read: a refund or sale in between makes this miss, and the whole thing is tried again
      const n = await tx.schoolSetting.updateMany({ where: { schoolId, smsCreditBalance: took }, data: { smsCreditBalance: 0 } });
      if (n.count !== 1) throw new Changed();
      await tx.smsCreditTransaction.create({ data: { schoolId, type: "ADJUSTMENT", credits: -took, note: ZERO_NOTE } });
    }
    if (took > 0 || cancelled > 0) {
      await audit(tx, {
        schoolId, userId: actorId, action: "SMS_CREDITS_ZERO", entity: "School", entityId: schoolId,
        before: { balance: took, waitingSms: cancelled }, after: { balance: 0, waitingSms: 0 },
      });
    }
    return { schoolId, took, cancelled };
  }).catch((e) => {
    if (e instanceof Changed) return null;
    throw e;
  });
  if (result) return { ok: true, result };
  // the balance moved while we worked (a refund, a sale): once more from the start
  return tries > 1 ? zeroSchoolCredits(schoolId, actorId, tries - 1) : { ok: false, error: "busy" };
}

/** Every real school's credits to 0. One school at a time: a problem in one never undoes the others. */
export async function zeroAllCredits(actorId: number) {
  const done: ZeroResult[] = [];
  for (const id of await zeroTargets()) {
    const r = await zeroSchoolCredits(id, actorId);
    if (r.ok) done.push(r.result);
  }
  return {
    schools: done.filter((d) => d.took > 0 || d.cancelled > 0).length,
    credits: done.reduce((n, d) => n + d.took, 0),
    cancelled: done.reduce((n, d) => n + d.cancelled, 0),
  };
}

class Changed extends Error {}
