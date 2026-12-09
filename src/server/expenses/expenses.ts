// Expenses and the monthly income / expense picture (ADMIN / ACCOUNTANT, US-6.9).
// Always called with `sdb`. A wrong entry is never deleted: it is VOID with a reason, like a
// receipt, and both adding and voiding are logged in AuditLog.
// "Income" here is the fee money actually taken (VALID receipts) — the same numbers as the
// collection report (src/server/fees/reports.ts).
import "server-only";
import { Prisma } from "@prisma/client";
import { dateOnly, dhakaDayEnd, dhakaDayStart, toDhakaYmd, ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { cleanReason } from "@/server/fees/corrections";
import { personName } from "@/server/fees/reports";
import { addMonthsYm, daysOfMonth } from "@/server/services/attendance";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import type { ExpenseInput } from "./expense-schema";

const USER = { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;
const monthDays = (ym: string) => {
  const days = daysOfMonth(ym);
  return { first: days[0], last: days[days.length - 1] };
};

export async function addExpense(sdb: SchoolDb, schoolId: number, input: ExpenseInput, actorId: number, headId: number | null = null, accountId: number | null = null) {
  return sdb.$transaction(async (tx) => {
    const e = await tx.expense.create({
      data: { schoolId, ...input, headId, accountId, date: dateOnly(input.date), amount: new Prisma.Decimal(input.amount), createdById: actorId },
    });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Expense", entityId: e.id, after: { ...input } });
    return e.id;
  });
}

export async function voidExpense(sdb: SchoolDb, schoolId: number, id: number, rawReason: string, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const reason = cleanReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const e = await sdb.expense.findUnique({ where: { id }, select: { id: true, status: true, category: true, amount: true, date: true } });
  if (!e) return { ok: false, error: "notFound" };
  if (e.status === "VOID") return { ok: false, error: "alreadyVoid" };
  return sdb.$transaction(async (tx) => {
    const n = await tx.expense.updateMany({ where: { id, status: "VALID" }, data: { status: "VOID", voidReason: reason, voidedById: actorId, voidedAt: new Date() } });
    if (n.count !== 1) return { ok: false as const, error: "alreadyVoid" };
    await audit(tx, {
      schoolId, userId: actorId, action: "VOID", entity: "Expense", entityId: id,
      before: { status: "VALID" },
      after: { status: "VOID", reason, category: e.category, amount: amountText(e.amount), date: ymdOf(e.date) },
    });
    return { ok: true as const };
  });
}

/** One month's expenses (newest first), totals by category, and the categories used before (for suggestions). */
export async function monthExpenses(sdb: SchoolDb, ym: string) {
  const { first, last } = monthDays(ym);
  const [rows, used] = await Promise.all([
    sdb.expense.findMany({
      where: { date: { gte: dateOnly(first), lte: dateOnly(last) } },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      select: {
        id: true, date: true, category: true, description: true, amount: true, method: true, voucherNo: true, status: true, voidReason: true, createdAt: true,
        createdBy: USER, voidedBy: USER,
      },
    }),
    sdb.expense.groupBy({ by: ["category"], where: { status: "VALID" }, _count: { _all: true }, orderBy: [{ _count: { category: "desc" } }, { category: "asc" }], take: 30 }),
  ]);
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    if (r.status === "VOID") continue;
    const p = toPaisa(amountText(r.amount));
    total += p;
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + p);
  }
  return {
    rows: rows.map((r) => ({ ...r, date: ymdOf(r.date), amount: amountText(r.amount), createdBy: personName(r.createdBy), voidedBy: r.voidedBy ? personName(r.voidedBy) : null })),
    total: fromPaisa(total),
    count: rows.filter((r) => r.status === "VALID").length,
    byCategory: [...byCategory].sort((a, b) => b[1] - a[1]).map(([category, p]) => ({ category, total: fromPaisa(p) })),
    usedCategories: used.map((u) => u.category),
  };
}

/** Income (fees taken), expense and what is left, month by month for the 12 months ending with `lastYm`. */
export async function incomeExpense(sdb: SchoolDb, lastYm: string, months = 12) {
  const firstYm = addMonthsYm(lastYm, -(months - 1));
  const { last } = monthDays(lastYm);
  const [payments, expenses] = await Promise.all([
    sdb.payment.findMany({ where: { status: "VALID", paidAt: { gte: dhakaDayStart(`${firstYm}-01`), lte: dhakaDayEnd(last) } }, select: { amount: true, paidAt: true } }),
    sdb.expense.findMany({ where: { status: "VALID", date: { gte: dateOnly(`${firstYm}-01`), lte: dateOnly(last) } }, select: { amount: true, date: true } }),
  ]);
  const income = new Map<string, number>();
  const spent = new Map<string, number>();
  for (const p of payments) {
    const ym = toDhakaYmd(p.paidAt).slice(0, 7);
    income.set(ym, (income.get(ym) ?? 0) + toPaisa(amountText(p.amount)));
  }
  for (const e of expenses) {
    const ym = ymdOf(e.date).slice(0, 7);
    spent.set(ym, (spent.get(ym) ?? 0) + toPaisa(amountText(e.amount)));
  }
  const list = Array.from({ length: months }, (_, i) => addMonthsYm(firstYm, i)).map((ym) => {
    const inc = income.get(ym) ?? 0;
    const exp = spent.get(ym) ?? 0;
    return { ym, income: fromPaisa(inc), expense: fromPaisa(exp), balance: fromPaisa(inc - exp) };
  });
  const sum = (k: "income" | "expense") => list.reduce((s, m) => s + toPaisa(m[k]), 0);
  return { months: list, income: fromPaisa(sum("income")), expense: fromPaisa(sum("expense")), balance: fromPaisa(sum("income") - sum("expense")) };
}
