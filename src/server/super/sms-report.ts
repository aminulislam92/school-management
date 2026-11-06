// The SMS money report and credit sales (SUPER_ADMIN, /super/sms/report, T5.7a). Plain `db`:
// across all schools. Months are Bangladesh months ("2026-11" = 1–30 Nov, Dhaka time).
//   price       PlatformSetting.creditPricePaisa: what one credit is worth (৳0.40 by default)
//   packages    what the super admin sells (1000 credits for ৳400 …); used on a school's page
//   sell        credits added to a school with what it paid → SmsCreditTransaction PURCHASE
import "server-only";
import { addMonths, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { forSchool } from "@/server/db/school-db";
import { moneyBySchool, totals } from "@/server/sms/profit";
import { changeCredits } from "@/server/sms/queue";
import { LOW_CREDITS } from "@/server/sms/usage";

export const monthOf = (d: Date) => toDhakaYmd(d).slice(0, 7);
export const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
/** The last `n` months, newest first: ["2026-11", "2026-10", …]. */
export const lastMonths = (now: Date, n = 12) => Array.from({ length: n }, (_, i) => addMonths(`${monthOf(now)}-01`, -i).slice(0, 7));

export async function smsMoneyReport(month: string) {
  const from = dhakaDayStart(`${month}-01`);
  const to = dhakaDayStart(addMonths(`${month}-01`, 1));
  const [setting, usage, purchases, failed] = await Promise.all([
    db.platformSetting.findUnique({ where: { id: 1 }, select: { creditPricePaisa: true } }),
    db.smsMessage.groupBy({
      by: ["schoolId", "driver"],
      // FAILED with a sentAt = went out but never arrived (delivery report): charged and paid for
      where: { status: { in: ["SENT", "DELIVERED", "FAILED"] }, sentAt: { gte: from, lt: to } },
      _sum: { parts: true, credits: true, costPaisa: true },
      _count: { _all: true },
    }),
    db.smsCreditTransaction.groupBy({ by: ["schoolId"], where: { type: "PURCHASE", createdAt: { gte: from, lt: to } }, _sum: { credits: true, amount: true } }),
    db.smsMessage.groupBy({ by: ["schoolId"], where: { status: "FAILED", createdAt: { gte: from, lt: to } }, _count: { _all: true } }),
  ]);
  const price = setting?.creditPricePaisa ?? 40;
  const rows = moneyBySchool(
    usage.map((u) => ({ schoolId: u.schoolId, driver: u.driver, parts: u._sum.parts ?? 0, credits: u._sum.credits ?? 0, costPaisa: u._sum.costPaisa ?? 0, messages: u._count._all })),
    purchases.map((p) => ({ schoolId: p.schoolId, credits: p._sum.credits ?? 0, amountPaisa: Math.round(Number(p._sum.amount ?? 0) * 100) })),
    price,
  );
  const schools = await db.school.findMany({ where: { id: { in: rows.map((r) => r.schoolId) } }, select: { id: true, nameBn: true, nameEn: true, code: true, setting: { select: { smsCreditBalance: true } } } });
  return {
    month, price,
    rows: rows.map((r) => ({ ...r, school: schools.find((s) => s.id === r.schoolId)!, failed: failed.find((f) => f.schoolId === r.schoolId)?._count._all ?? 0 })),
    total: totals(rows),
  };
}
export type SmsMoneyReport = Awaited<ReturnType<typeof smsMoneyReport>>;

/**
 * Open schools running low on SMS credits (fewer than LOW_CREDITS), fewest first, with their
 * last purchase and how much they used in the last 30 days — whom to call and sell to.
 */
export async function lowCreditSchools(now = new Date()) {
  const schools = await db.school.findMany({
    where: { status: "ACTIVE", setting: { smsCreditBalance: { lt: LOW_CREDITS } } },
    select: { id: true, code: true, nameBn: true, nameEn: true, phone: true, setting: { select: { smsCreditBalance: true } } },
  });
  const ids = schools.map((s) => s.id);
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [last, used] = ids.length
    ? await Promise.all([
        db.smsCreditTransaction.groupBy({ by: ["schoolId"], where: { schoolId: { in: ids }, type: "PURCHASE" }, _max: { createdAt: true } }),
        db.smsCreditTransaction.groupBy({ by: ["schoolId"], where: { schoolId: { in: ids }, type: "USAGE", createdAt: { gte: since } }, _sum: { credits: true } }),
      ])
    : [[], []];
  return schools
    .map((s) => ({
      ...s,
      balance: s.setting?.smsCreditBalance ?? 0,
      lastPurchase: last.find((l) => l.schoolId === s.id)?._max.createdAt ?? null,
      used30: 0 - (used.find((u) => u.schoolId === s.id)?._sum.credits ?? 0),
    }))
    .sort((a, b) => a.balance - b.balance || b.used30 - a.used30);
}

export const listPackages = (onlyActive = false) =>
  db.smsCreditPackage.findMany({ where: onlyActive ? { isActive: true } : {}, orderBy: [{ isActive: "desc" }, { credits: "asc" }], select: { id: true, name: true, credits: true, pricePaisa: true, isActive: true } });

export async function savePackage(input: { name: string; credits: number; pricePaisa: number }, actorId: number) {
  await db.$transaction(async (tx) => {
    const p = await tx.smsCreditPackage.create({ data: input });
    await audit(tx, { schoolId: null, userId: actorId, action: "CREATE", entity: "SmsCreditPackage", entityId: p.id, after: input });
  });
}

export async function setPackageActive(id: number, isActive: boolean, actorId: number) {
  const p = await db.smsCreditPackage.findUnique({ where: { id }, select: { isActive: true, name: true } });
  if (!p || p.isActive === isActive) return;
  await db.$transaction(async (tx) => {
    await tx.smsCreditPackage.update({ where: { id }, data: { isActive } });
    await audit(tx, { schoolId: null, userId: actorId, action: isActive ? "ENABLE" : "DISABLE", entity: "SmsCreditPackage", entityId: id, before: { isActive: p.isActive }, after: { isActive, name: p.name } });
  });
}

export async function saveCreditPrice(pricePaisa: number, actorId: number) {
  const before = await db.platformSetting.findUnique({ where: { id: 1 }, select: { creditPricePaisa: true } });
  await db.$transaction(async (tx) => {
    await tx.platformSetting.upsert({ where: { id: 1 }, update: { creditPricePaisa: pricePaisa }, create: { id: 1, creditPricePaisa: pricePaisa } });
    await audit(tx, { schoolId: null, userId: actorId, action: "UPDATE", entity: "SmsCreditPrice", entityId: 1, before: { pricePaisa: before?.creditPricePaisa ?? 40 }, after: { pricePaisa } });
  });
}

/**
 * Sell credits to a school: a package, or a custom number of credits, with what was paid.
 * `credits` negative = a correction (taking credits back, never below 0), no money.
 */
export async function sellCredits(schoolId: number, input: { credits: number; amountPaisa: number; note: string | null }, actorId: number) {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { id: true } });
  if (!school) return { ok: false as const, error: "notFound" };
  const type = input.credits > 0 ? "PURCHASE" : "ADJUSTMENT";
  const r = await changeCredits(forSchool(schoolId), schoolId, input.credits, type, input.note, input.credits > 0 ? (input.amountPaisa / 100).toFixed(2) : undefined);
  if (!r.ok) return r;
  await audit(db, { schoolId, userId: actorId, action: type === "PURCHASE" ? "SMS_CREDITS" : "SMS_CREDITS_ADJUST", entity: "School", entityId: schoolId, after: { credits: input.credits, amount: (input.amountPaisa / 100).toFixed(2), note: input.note, balance: r.balance } });
  return r;
}
