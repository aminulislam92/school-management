// A school's SMS credits month by month (US-0.4, T6.3): what was bought, what was used and
// for what (absence, receipts, bulk …), what came back for failed messages. Shown to the
// super admin on the school's page and to the school's admin on /admin/sms/logs.
// Always `sdb`. Months are Bangladesh months.
import "server-only";
import type { SmsPurpose } from "@prisma/client";
import { addMonths, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";

/** Below this many credits a school is "low": the dashboard warns, the admins get one SMS. */
export const LOW_CREDITS = 50;

export type MonthUsage = {
  month: string; // "2026-11"
  bought: number;
  paid: string; // ৳ for what was bought, "0.00" if nothing
  used: number; // net: charged minus given back
  refunded: number;
  adjusted: number; // the super admin's corrections (+ / −)
  byPurpose: Partial<Record<SmsPurpose, number>>; // net credits per kind of SMS
  messages: number; // SMS charged that month (free platform reminders not counted)
};

const monthRange = (m: string) => ({ gte: dhakaDayStart(`${m}-01`), lt: dhakaDayStart(addMonths(`${m}-01`, 1)) });

/** The last `months` months, newest first. */
export async function creditUsage(sdb: SchoolDb, now: Date, months = 6): Promise<MonthUsage[]> {
  const list = Array.from({ length: months }, (_, i) => addMonths(`${toDhakaYmd(now).slice(0, 7)}-01`, -i).slice(0, 7));
  return Promise.all(
    list.map(async (month) => {
      const createdAt = monthRange(month);
      const [byType, refunds, byPurpose] = await Promise.all([
        sdb.smsCreditTransaction.groupBy({ by: ["type"], where: { createdAt }, _sum: { credits: true, amount: true } }),
        sdb.smsCreditTransaction.aggregate({ where: { createdAt, type: "ADJUSTMENT", note: { startsWith: "refund:" } }, _sum: { credits: true } }),
        sdb.smsMessage.groupBy({ by: ["purpose"], where: { createdAt, credits: { gt: 0 } }, _sum: { credits: true }, _count: { _all: true } }),
      ]);
      const sum = (type: string) => byType.find((x) => x.type === type)?._sum.credits ?? 0;
      const refunded = refunds._sum.credits ?? 0;
      return {
        month,
        bought: sum("PURCHASE"),
        paid: byType.find((x) => x.type === "PURCHASE")?._sum.amount?.toFixed(2) ?? "0.00",
        used: 0 - sum("USAGE") - refunded,
        refunded,
        adjusted: sum("ADJUSTMENT") - refunded,
        byPurpose: Object.fromEntries(byPurpose.map((p) => [p.purpose, p._sum.credits ?? 0])),
        messages: byPurpose.reduce((s, p) => s + p._count._all, 0),
      };
    }),
  );
}
