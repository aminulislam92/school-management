// Expenses and the monthly income / expense picture (ADMIN / ACCOUNTANT, US-6.9).
// Always called with `sdb`. A wrong entry is never deleted: it is VOID with a reason, like a
// receipt, and both adding and voiding are logged in AuditLog.
// "Income" here is the fee money actually taken (VALID receipts) — the same numbers as the
// collection report (src/server/fees/reports.ts).
import "server-only";
import { randomBytes } from "node:crypto";
import { DOC_MAX_BYTES, sniffDoc } from "@/server/admission/admission-docs-schema";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { Prisma, type ExpenseApproval } from "@prisma/client";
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

export async function addExpense(
  sdb: SchoolDb, schoolId: number, input: ExpenseInput, actorId: number, headId: number | null = null, accountId: number | null = null,
  extra: { grantId?: number | null; approval?: ExpenseApproval; grant?: string | null } = {},
) {
  const approval = extra.approval ?? "APPROVED";
  return sdb.$transaction(async (tx) => {
    const e = await tx.expense.create({
      data: {
        schoolId, ...input, headId, accountId, grantId: extra.grantId ?? null, approval, date: dateOnly(input.date), amount: new Prisma.Decimal(input.amount), createdById: actorId,
        ...(approval === "APPROVED" ? { approvedById: actorId, approvedAt: new Date() } : {}),
      },
    });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Expense", entityId: e.id, after: { ...input, ...(extra.grant ? { grant: extra.grant } : {}), ...(approval !== "APPROVED" ? { approval } : {}) } });
    return e.id;
  });
}

// ── T21.4: approval ─────────────────────────────────────────────────────

/** The school's limit: above it an expense waits for an approver ("5000.00"; null: never). No settings yet: ৳5,000. */
export async function approvalLimit(sdb: SchoolDb): Promise<string | null> {
  const s = await sdb.schoolSetting.findFirst({ select: { expenseApprovalOver: true } });
  if (!s) return "5000.00";
  return s.expenseApprovalOver ? amountText(s.expenseApprovalOver) : null;
}

/** Waiting expenses, oldest first (for those who approve). */
export async function pendingExpenses(sdb: SchoolDb) {
  const rows = await sdb.expense.findMany({
    where: { status: "VALID", approval: "PENDING" },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: { id: true, date: true, category: true, description: true, amount: true, method: true, voucherNo: true, voucherKey: true, createdBy: USER, grant: { select: { title: true } }, account: { select: { name: true } } },
  });
  return rows.map((r) => ({ ...r, date: ymdOf(r.date), amount: amountText(r.amount), createdBy: personName(r.createdBy) }));
}

type Decision = { approve: true; resolutionNo: string | null } | { approve: false; reason: string };

/** An approver's answer: approved (with the committee's resolution number, if any) or refused with a reason. */
export async function decideExpense(sdb: SchoolDb, schoolId: number, id: number, d: Decision, actorId: number): Promise<{ ok: true; createdById: number } | { ok: false; error: string }> {
  const reason = d.approve ? null : cleanReason(d.reason);
  if (!d.approve && !reason) return { ok: false, error: "reason" };
  const e = await sdb.expense.findFirst({ where: { id }, select: { status: true, approval: true, category: true, amount: true, date: true, createdById: true } });
  if (!e || e.status !== "VALID") return { ok: false, error: "notFound" };
  if (e.approval !== "PENDING") return { ok: false, error: "decided" };
  const resolutionNo = d.approve ? (d.resolutionNo?.trim().replace(/\s+/g, " ").slice(0, 60) || null) : null;
  return sdb.$transaction(async (tx) => {
    const n = await tx.expense.updateMany({
      where: { id, status: "VALID", approval: "PENDING" },
      data: d.approve ? { approval: "APPROVED", approvedById: actorId, approvedAt: new Date(), resolutionNo } : { approval: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectReason: reason },
    });
    if (n.count !== 1) return { ok: false as const, error: "decided" };
    await audit(tx, {
      schoolId, userId: actorId, action: d.approve ? "APPROVE" : "REJECT", entity: "Expense", entityId: id,
      before: { approval: "PENDING" },
      after: { approval: d.approve ? "APPROVED" : "REJECTED", category: e.category, amount: amountText(e.amount), date: ymdOf(e.date), ...(resolutionNo ? { resolutionNo } : {}), ...(reason ? { reason } : {}) },
    });
    return { ok: true as const, createdById: e.createdById };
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
        approval: true, resolutionNo: true, rejectReason: true, voucherKey: true, grant: { select: { title: true } }, account: { select: { name: true } },
        createdBy: USER, voidedBy: USER,
      },
    }),
    sdb.expense.groupBy({ by: ["category"], where: { status: "VALID" }, _count: { _all: true }, orderBy: [{ _count: { category: "desc" } }, { category: "asc" }], take: 30 }),
  ]);
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    if (r.status === "VOID" || r.approval !== "APPROVED") continue; // T21.4: waiting or refused: not spent
    const p = toPaisa(amountText(r.amount));
    total += p;
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + p);
  }
  return {
    rows: rows.map((r) => ({ ...r, date: ymdOf(r.date), amount: amountText(r.amount), createdBy: personName(r.createdBy), voidedBy: r.voidedBy ? personName(r.voidedBy) : null })),
    total: fromPaisa(total),
    count: rows.filter((r) => r.status === "VALID" && r.approval === "APPROVED").length,
    byCategory: [...byCategory].sort((a, b) => b[1] - a[1]).map(([category, p]) => ({ category, total: fromPaisa(p) })),
    usedCategories: used.map((u) => u.category),
  };
}

/** Income (fees taken), expense and what is left, month by month for the 12 months ending with `lastYm`. */
export async function incomeExpense(sdb: SchoolDb, lastYm: string, months = 12) {
  const firstYm = addMonthsYm(lastYm, -(months - 1));
  const { last } = monthDays(lastYm);
  const [payments, others, expenses] = await Promise.all([
    sdb.payment.findMany({ where: { status: "VALID", paidAt: { gte: dhakaDayStart(`${firstYm}-01`), lte: dhakaDayEnd(last) } }, select: { amount: true, paidAt: true } }),
    // T21.6: other income (grants, donations, rent …) is income too
    sdb.otherIncome.findMany({ where: { status: "VALID", date: { gte: dateOnly(`${firstYm}-01`), lte: dateOnly(last) } }, select: { amount: true, date: true } }),
    sdb.expense.findMany({ where: { status: "VALID", approval: "APPROVED", date: { gte: dateOnly(`${firstYm}-01`), lte: dateOnly(last) } }, select: { amount: true, date: true } }),
  ]);
  const income = new Map<string, number>();
  const spent = new Map<string, number>();
  for (const p of payments) {
    const ym = toDhakaYmd(p.paidAt).slice(0, 7);
    income.set(ym, (income.get(ym) ?? 0) + toPaisa(amountText(p.amount)));
  }
  for (const o of others) {
    const ym = ymdOf(o.date).slice(0, 7);
    income.set(ym, (income.get(ym) ?? 0) + toPaisa(amountText(o.amount)));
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

/** T21.4: the bill's picture (shrunk to WebP) or PDF, private; replaces the old one. */
export async function setExpenseVoucher(sdb: SchoolDb, schoolId: number, id: number, file: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "notFound" | "empty" | "tooBig" | "type" }> {
  const e = await sdb.expense.findFirst({ where: { id }, select: { voucherKey: true, category: true, amount: true } });
  if (!e) return { ok: false, error: "notFound" };
  if (file.length === 0) return { ok: false, error: "empty" };
  if (file.length > DOC_MAX_BYTES) return { ok: false, error: "tooBig" };
  const type = sniffDoc(file);
  if (!type) return { ok: false, error: "type" };
  let body = file;
  let ext = "pdf";
  if (type === "image") {
    const c = await cleanImage(file, "document");
    if (!c.ok) return { ok: false, error: c.error === "tooBig" ? "tooBig" : "type" };
    body = c.data;
    ext = c.ext;
  }
  const key = `schools/${schoolId}/expenses/${id}-${randomBytes(6).toString("hex")}.${ext}`;
  const store = getFileStore();
  await store.put(key, body);
  await sdb.$transaction(async (tx) => {
    await tx.expense.updateMany({ where: { id }, data: { voucherKey: key } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Expense", entityId: id, before: { category: e.category, amount: amountText(e.amount), voucher: e.voucherKey ? "yes" : "no" }, after: { category: e.category, amount: amountText(e.amount), voucher: "yes" } });
  });
  if (e.voucherKey) await store.delete(e.voucherKey).catch(() => {});
  return { ok: true, key };
}
