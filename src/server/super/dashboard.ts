// The super admin's dashboard (US-0.5, T6.4). Plain `db`: across all schools. Months are
// Bangladesh months. Numbers are counted fresh on each visit.
//   schools    open / suspended by the super admin / closed; open ones by subscription group
//   students   active students in open schools, and the biggest schools
//   income     subscription payments this month and last, the last 6 months; the SMS profit
//              and cash for credits this month; what paying schools bring every month (MRR)
//   watch      whom to call: view-only, in grace, ending in 7 days, no subscription
import "server-only";
import { addMonths, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { platformSummary } from "@/server/services/platform-summary";
import { LOW_CREDITS } from "@/server/sms/usage";
import { smsMoneyReport } from "./sms-report";

const monthRange = (m: string) => ({ gte: dhakaDayStart(`${m}-01`), lt: dhakaDayStart(addMonths(`${m}-01`, 1)) });

export async function platformDashboard(now: Date) {
  const month = toDhakaYmd(now).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(`${month}-01`, -i).slice(0, 7)).reverse(); // oldest first

  const [byStatus, open, students, bigSchools, paid, sms, lowCredits] = await Promise.all([
    db.school.groupBy({ by: ["status"], _count: { _all: true } }),
    db.school.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true, code: true, nameBn: true, nameEn: true, phone: true,
        subscriptions: { where: { status: { not: "CANCELLED" } }, select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { name: true, price: true, billingCycle: true } } } },
      },
    }),
    db.student.count({ where: { status: "ACTIVE", school: { status: "ACTIVE" } } }),
    db.student.groupBy({ by: ["schoolId"], where: { status: "ACTIVE", school: { status: "ACTIVE" } }, _count: { _all: true }, orderBy: { _count: { schoolId: "desc" } }, take: 5 }),
    Promise.all(months.map((m) => db.subscriptionPayment.aggregate({ where: { paidAt: monthRange(m) }, _sum: { amount: true }, _count: { _all: true } }))),
    smsMoneyReport(month),
    db.school.count({ where: { status: "ACTIVE", setting: { smsCreditBalance: { lt: LOW_CREDITS } } } }),
  ]);

  const summary = platformSummary(
    open.map((s) => ({ id: s.id, subs: s.subscriptions.map((x) => ({ ...x, plan: { price: x.plan.price.toString(), billingCycle: x.plan.billingCycle } })) })),
    now,
  );
  const school = new Map(open.map((s) => [s.id, s]));
  const plans = new Map(open.flatMap((s) => s.subscriptions.map((x) => [x.id, x.plan.name] as const)));
  const paisa = (d: { toString(): string } | null) => Math.round(Number(d?.toString() ?? 0) * 100);
  const income = months.map((m, i) => ({ month: m, paisa: paisa(paid[i]._sum.amount), payments: paid[i]._count._all }));
  const count = (st: string) => byStatus.find((b) => b.status === st)?._count._all ?? 0;

  return {
    month,
    schools: { open: count("ACTIVE"), suspended: count("SUSPENDED"), closed: count("CLOSED"), groups: summary.counts },
    students,
    bigSchools: bigSchools.map((b) => ({ ...school.get(b.schoolId)!, students: b._count._all })).filter((b) => b.id),
    income: {
      months: income,
      thisMonth: income.at(-1)!,
      lastMonth: income.at(-2)!,
      mrrPaisa: summary.mrrPaisa,
      smsProfitPaisa: sms.total.profit,
      smsCashPaisa: sms.total.cash,
    },
    lowCredits,
    watch: summary.watch.map((w) => {
      const s = school.get(w.id)!;
      const sub = s.subscriptions.find((x) => x.endsAt.getTime() === w.access.endsAt?.getTime());
      return { id: s.id, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, phone: s.phone, group: w.group, status: w.access.status, endsAt: w.access.endsAt, graceEndsAt: w.access.graceEndsAt, daysLeft: w.access.daysLeft, plan: sub ? plans.get(sub.id) ?? null : null };
    }),
  };
}
export type PlatformDashboard = Awaited<ReturnType<typeof platformDashboard>>;
