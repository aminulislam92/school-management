// The year's budget (T21.5): per head (income and expense) for a fiscal year July–June, against
// what actually happened — approved expenses and other income of the head in that year (fees are
// shown as they came, without a budget). Saved all at once (audited: what changed, by head name);
// copied from the year before. Over 90% of an expense head's budget, and over 100%, those who set
// the budget hear once (the bell).
import "server-only";
import { Prisma, type FinanceKind } from "@prisma/client";
import { dateOnly, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { budgetStep, budgetUse, fiscalRange, fiscalYearOf } from "./budget-rules";

const sumOf = (v: Prisma.Decimal | null | undefined) => (v ? amountText(v) : "0.00");

/** Each head's budget and actual in the year, by kind; and the fees taken that year. */
export async function budgetYear(sdb: SchoolDb, fy: number) {
  const { first, last } = fiscalRange(fy);
  const [heads, budgets, spent, got, fees] = await Promise.all([
    sdb.financeHead.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { id: "asc" }], select: { id: true, kind: true, nameBn: true, nameEn: true, isActive: true } }),
    sdb.financeBudget.findMany({ where: { fiscalYear: fy }, select: { headId: true, amount: true } }),
    sdb.expense.groupBy({ by: ["headId"], where: { status: "VALID", approval: "APPROVED", date: { gte: dateOnly(first), lte: dateOnly(last) } }, _sum: { amount: true } }),
    sdb.otherIncome.groupBy({ by: ["headId"], where: { status: "VALID", date: { gte: dateOnly(first), lte: dateOnly(last) } }, _sum: { amount: true } }),
    sdb.payment.aggregate({ where: { status: "VALID", paidAt: { gte: dhakaDayStart(first), lte: dhakaDayEnd(last) } }, _sum: { amount: true } }),
  ]);
  const budgetOf = new Map(budgets.map((b) => [b.headId, amountText(b.amount)]));
  const actualOf = new Map<number, string>([...spent, ...got].flatMap((g) => (g.headId ? [[g.headId, sumOf(g._sum.amount)] as [number, string]] : [])));
  const rows = heads
    .map((h) => {
      const budget = budgetOf.get(h.id) ?? null;
      const actual = actualOf.get(h.id) ?? "0.00";
      return { ...h, budget, actual, left: budget ? fromPaisa(toPaisa(budget) - toPaisa(actual)) : null, ...budgetUse(budget, actual) };
    })
    // a switched-off head stays only while it has a budget or something happened under it this year
    .filter((r) => r.isActive || r.budget || toPaisa(r.actual) > 0);
  const total = (kind: FinanceKind, k: "budget" | "actual") => fromPaisa(rows.filter((r) => r.kind === kind).reduce((s, r) => s + toPaisa(r[k] ?? "0.00"), 0));
  return {
    rows,
    fees: sumOf(fees._sum.amount),
    totals: { incomeBudget: total("INCOME", "budget"), incomeActual: total("INCOME", "actual"), expenseBudget: total("EXPENSE", "budget"), expenseActual: total("EXPENSE", "actual") },
  };
}

/** Saves the year's budget (a head with null: none); the audit log has what changed, by head name. */
export async function saveBudget(sdb: SchoolDb, schoolId: number, fy: number, data: Map<number, string | null>, actorId: number) {
  const [heads, before] = await Promise.all([
    sdb.financeHead.findMany({ where: { id: { in: [...data.keys()] } }, select: { id: true, nameBn: true } }),
    sdb.financeBudget.findMany({ where: { fiscalYear: fy }, select: { headId: true, amount: true } }),
  ]);
  const name = new Map(heads.map((h) => [h.id, h.nameBn]));
  const was = new Map(before.map((b) => [b.headId, amountText(b.amount)]));
  const changed: Record<string, { before: string | null; after: string | null }> = {};
  await sdb.$transaction(async (tx) => {
    for (const [headId, amount] of data) {
      if (!name.has(headId)) continue; // not this school's head
      const old = was.get(headId) ?? null;
      if (old === amount) continue;
      if (amount === null) await tx.financeBudget.deleteMany({ where: { fiscalYear: fy, headId } });
      else if (old === null) await tx.financeBudget.create({ data: { schoolId, fiscalYear: fy, headId, amount: new Prisma.Decimal(amount) } });
      else await tx.financeBudget.updateMany({ where: { fiscalYear: fy, headId }, data: { amount: new Prisma.Decimal(amount) } });
      changed[name.get(headId)!] = { before: old, after: amount };
    }
    if (Object.keys(changed).length) {
      await audit(tx, {
        schoolId, userId: actorId, action: "UPDATE", entity: "FinanceBudget", entityId: fy,
        before: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.before])),
        after: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.after])),
      });
    }
  });
  return Object.keys(changed).length;
}

/** The year before's budget as this year's (only heads with no budget yet this year). */
export async function copyBudget(sdb: SchoolDb, schoolId: number, fy: number, actorId: number) {
  const [prev, now] = await Promise.all([
    sdb.financeBudget.findMany({ where: { fiscalYear: fy - 1 }, select: { headId: true, amount: true } }),
    sdb.financeBudget.findMany({ where: { fiscalYear: fy }, select: { headId: true } }),
  ]);
  const have = new Set(now.map((b) => b.headId));
  const data = new Map(prev.filter((b) => !have.has(b.headId)).map((b) => [b.headId, amountText(b.amount) as string | null]));
  return data.size ? saveBudget(sdb, schoolId, fy, data, actorId) : 0;
}

/** After an approved expense: over 90% / 100% of its head's budget this year, the bell once per step. */
export async function budgetAlert(sdb: SchoolDb, schoolId: number, headId: number | null, ymd: string) {
  if (!headId) return 0;
  const fy = fiscalYearOf(ymd);
  const { first, last } = fiscalRange(fy);
  const [b, spent, head] = await Promise.all([
    sdb.financeBudget.findFirst({ where: { fiscalYear: fy, headId }, select: { amount: true } }),
    sdb.expense.aggregate({ where: { headId, status: "VALID", approval: "APPROVED", date: { gte: dateOnly(first), lte: dateOnly(last) } }, _sum: { amount: true } }),
    sdb.financeHead.findFirst({ where: { id: headId, kind: "EXPENSE" }, select: { nameBn: true } }),
  ]);
  if (!b || !head) return 0;
  const use = budgetUse(amountText(b.amount), sumOf(spent._sum.amount));
  const step = budgetStep(use.share);
  if (!step) return 0;
  return notify(sdb, {
    schoolId, to: { permission: "finance.setup" }, kind: "budget.alert",
    params: { head: head.nameBn, step, pct: Math.round(use.share * 100) }, link: `/admin/finance/budget?fy=${fy}`, refKey: `budget:${fy}:${headId}:${step}`,
  });
}
