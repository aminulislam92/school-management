// Other income and grants (T21.3): money the school receives besides fees — under an income head,
// from someone (named on the receipt), into an account (or by its method), maybe for a grant. A
// receipt number per school and year ("IN-2026-0001"); the PDF receipt goes to the giver. A wrong
// entry is VOID with a reason, never deleted. A grant (money for a purpose) adds up what came in
// for it and what was spent from it: what is left. Every step is audited (readable names).
import "server-only";
import { Prisma } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { cleanReason } from "@/server/fees/corrections";
import { personName } from "@/server/fees/reports";
import { daysOfMonth } from "@/server/services/attendance";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { incomeReceiptNo, type GrantInput, type IncomeInput } from "./income-schema";

type AddResult = { ok: true; id: number; receiptNo: string } | { ok: false; errors: Record<string, string> };

/** A new entry; the head, account and grant are checked against this school (sdb). */
export async function addIncome(sdb: SchoolDb, schoolId: number, input: IncomeInput, actorId: number): Promise<AddResult> {
  const [head, account, grant] = await Promise.all([
    sdb.financeHead.findFirst({ where: { id: input.headId, kind: "INCOME", isActive: true }, select: { id: true, nameBn: true } }),
    input.accountId ? sdb.financeAccount.findFirst({ where: { id: input.accountId, isActive: true }, select: { id: true, name: true } }) : null,
    input.grantId ? sdb.financeGrant.findFirst({ where: { id: input.grantId, isClosed: false }, select: { id: true, title: true } }) : null,
  ]);
  if (!head) return { ok: false, errors: { headId: "headId" } };
  if (input.accountId && !account) return { ok: false, errors: { accountId: "account" } };
  if (input.grantId && !grant) return { ok: false, errors: { grantId: "grant" } };
  const year = input.date.slice(0, 4);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await sdb.$transaction(async (tx) => {
        const last = await tx.otherIncome.findFirst({ where: { receiptNo: { startsWith: `IN-${year}-` } }, orderBy: { receiptNo: "desc" }, select: { receiptNo: true } });
        const receiptNo = incomeReceiptNo(year, (last ? Number(last.receiptNo.slice(8)) : 0) + 1);
        const row = await tx.otherIncome.create({
          data: { schoolId, receiptNo, headId: head.id, accountId: account?.id ?? null, grantId: grant?.id ?? null, date: dateOnly(input.date), amount: new Prisma.Decimal(input.amount), method: input.method, fromName: input.fromName, fromPhone: input.fromPhone, fromAddress: input.fromAddress, note: input.note, createdById: actorId },
        });
        await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "OtherIncome", entityId: row.id, after: { receiptNo, head: head.nameBn, amount: input.amount, date: input.date, from: input.fromName, method: input.method, account: account?.name ?? null, grant: grant?.title ?? null } });
        return { ok: true as const, id: row.id, receiptNo };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // two entries took the same number: try the next
      throw e;
    }
  }
  return { ok: false, errors: { form: "busy" } };
}

export async function voidIncome(sdb: SchoolDb, schoolId: number, id: number, rawReason: string, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const reason = cleanReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const r = await sdb.otherIncome.findFirst({ where: { id }, select: { status: true, receiptNo: true, amount: true, fromName: true } });
  if (!r) return { ok: false, error: "notFound" };
  if (r.status === "VOID") return { ok: false, error: "alreadyVoid" };
  return sdb.$transaction(async (tx) => {
    const n = await tx.otherIncome.updateMany({ where: { id, status: "VALID" }, data: { status: "VOID", voidReason: reason, voidedById: actorId, voidedAt: new Date() } });
    if (n.count !== 1) return { ok: false as const, error: "alreadyVoid" };
    await audit(tx, { schoolId, userId: actorId, action: "VOID", entity: "OtherIncome", entityId: id, before: { status: "VALID" }, after: { status: "VOID", reason, receiptNo: r.receiptNo, amount: amountText(r.amount), from: r.fromName } });
    return { ok: true as const };
  });
}

const USER = { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;

/** One month's entries (newest first) and the total of the valid ones. */
export async function monthIncome(sdb: SchoolDb, ym: string) {
  const days = daysOfMonth(ym);
  const rows = await sdb.otherIncome.findMany({
    where: { date: { gte: dateOnly(days[0]), lte: dateOnly(days[days.length - 1]) } },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    select: {
      id: true, receiptNo: true, date: true, amount: true, method: true, fromName: true, fromPhone: true, note: true, status: true, voidReason: true,
      head: { select: { nameBn: true, nameEn: true } }, account: { select: { name: true } }, grant: { select: { title: true } }, createdById: true,
    },
  });
  const total = rows.filter((r) => r.status === "VALID").reduce((s, r) => s + toPaisa(amountText(r.amount)), 0);
  return { rows: rows.map((r) => ({ ...r, date: ymdOf(r.date), amount: amountText(r.amount) })), total: fromPaisa(total) };
}

/** One entry with everything its receipt shows. */
export async function incomeReceipt(sdb: SchoolDb, id: number) {
  const r = await sdb.otherIncome.findFirst({
    where: { id },
    select: {
      id: true, receiptNo: true, date: true, amount: true, method: true, fromName: true, fromPhone: true, fromAddress: true, note: true, status: true, voidReason: true, createdAt: true,
      head: { select: { nameBn: true, nameEn: true } }, grant: { select: { title: true, purpose: true } }, createdById: true,
    },
  });
  if (!r) return null;
  const [school, by] = await Promise.all([
    sdb.school.findFirstOrThrow({ select: { nameBn: true, nameEn: true, eiin: true, phone: true, addressLine: true, upazila: true, district: true, logoUrl: true } }),
    sdb.user.findFirst({ where: { id: r.createdById }, select: USER.select }),
  ]);
  return { ...r, date: ymdOf(r.date), amount: amountText(r.amount), school, receivedBy: by ? personName(by) : null };
}

// ── Grants ──────────────────────────────────────────────────────────────

/** Every grant with what came in for it, what was spent from it, and what is left. */
export async function listGrants(sdb: SchoolDb) {
  const [grants, ins, outs] = await Promise.all([
    sdb.financeGrant.findMany({ orderBy: [{ isClosed: "asc" }, { id: "desc" }], select: { id: true, title: true, giver: true, purpose: true, isClosed: true, createdAt: true } }),
    sdb.otherIncome.groupBy({ by: ["grantId"], where: { status: "VALID", grantId: { not: null } }, _sum: { amount: true } }),
    sdb.expense.groupBy({ by: ["grantId"], where: { status: "VALID", approval: "APPROVED", grantId: { not: null } }, _sum: { amount: true } }),
  ]);
  const of = (rows: { grantId: number | null; _sum: { amount: Prisma.Decimal | null } }[], id: number) => {
    const r = rows.find((x) => x.grantId === id);
    return r?._sum.amount ? amountText(r._sum.amount) : "0.00";
  };
  return grants.map((g) => {
    const received = of(ins, g.id);
    const spent = of(outs, g.id);
    return { ...g, received, spent, left: fromPaisa(toPaisa(received) - toPaisa(spent)) };
  });
}

export async function addGrant(sdb: SchoolDb, schoolId: number, input: GrantInput, actorId: number) {
  return sdb.$transaction(async (tx) => {
    const g = await tx.financeGrant.create({ data: { schoolId, ...input } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "FinanceGrant", entityId: g.id, after: { ...input } });
    return g.id;
  });
}

export async function setGrantClosed(sdb: SchoolDb, schoolId: number, id: number, closed: boolean, actorId: number) {
  const g = await sdb.financeGrant.findFirst({ where: { id }, select: { title: true, isClosed: true } });
  if (!g || g.isClosed === closed) return;
  await sdb.$transaction(async (tx) => {
    await tx.financeGrant.updateMany({ where: { id }, data: { isClosed: closed } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "FinanceGrant", entityId: id, before: { title: g.title, isClosed: g.isClosed }, after: { title: g.title, isClosed: closed } });
  });
}

/** The open grants, for a form. */
export function openGrants(sdb: SchoolDb) {
  return sdb.financeGrant.findMany({ where: { isClosed: false }, orderBy: { id: "desc" }, select: { id: true, title: true } });
}
