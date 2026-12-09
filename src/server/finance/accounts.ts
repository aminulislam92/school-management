// The school's cash and bank accounts (T21.2): where its money is. Each account starts from an
// opening balance on a date and takes the money of some payment methods by default (a method in
// one switched-on account only); an expense may name its account. The balance now = opening +
// fees in (receipts by method) − expenses out (its account, else by method) ± transfers, all from
// the opening date. The account number is sealed: only its last 4 digits are shown, and it never
// goes in the audit log. Transfers move money between two accounts; a wrong one is VOID, never deleted.
import "server-only";
import { Prisma, type PaymentMethod } from "@prisma/client";
import { amountText } from "@/lib/money";
import { dateOnly, dhakaDayEnd, dhakaDayStart, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import { seal } from "@/server/crypto/secret-box";
import type { SchoolDb } from "@/server/db/school-db";
import { cleanReason } from "@/server/fees/corrections";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { ALL_METHODS, balanceOf, MAX_ACCOUNTS, methodClash, type AccountInput, type TransferInput } from "./accounts-schema";

const select = {
  id: true, kind: true, name: true, bankName: true, branch: true, accountLast4: true, openingBalance: true, openingDate: true,
  methods: true, isActive: true, sortOrder: true,
} as const;

const methodsOf = (v: unknown): PaymentMethod[] => (Array.isArray(v) ? (v as string[]).filter((m): m is PaymentMethod => (ALL_METHODS as readonly string[]).includes(m)) : []);

/** The first time: a cash box taking cash, from today with 0 — the school sets its real opening balance. */
export async function ensureAccounts(sdb: SchoolDb, schoolId: number, today: string) {
  if (await sdb.financeAccount.count()) return false;
  await sdb.$transaction(async (tx) => {
    if (await tx.financeAccount.count()) return;
    const a = await tx.financeAccount.create({ data: { schoolId, kind: "CASH", name: "নগদ ক্যাশ", openingDate: dateOnly(today), methods: ["CASH", "OTHER"] } });
    await audit(tx, { schoolId, userId: null, action: "CREATE", entity: "FinanceAccount", entityId: a.id, after: { name: a.name, kind: "CASH", methods: "CASH, OTHER" } });
  });
  return true;
}

export async function listAccounts(sdb: SchoolDb) {
  const rows = await sdb.financeAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select });
  return rows.map((r) => ({ ...r, openingBalance: amountText(r.openingBalance), openingDate: ymdOf(r.openingDate), methods: methodsOf(r.methods) }));
}
export type AccountRow = Awaited<ReturnType<typeof listAccounts>>[number];

type SaveResult = { ok: true; id: number } | { ok: false; errors: Record<string, string> };

/** Adds (id null) or changes an account. A method another switched-on account takes is refused. */
export async function saveAccount(sdb: SchoolDb, schoolId: number, id: number | null, input: AccountInput, actorId: number): Promise<SaveResult> {
  const all = await sdb.financeAccount.findMany({ select: { id: true, isActive: true, methods: true, name: true } });
  if (id && !all.some((a) => a.id === id)) return { ok: false, errors: { form: "notFound" } };
  if (!id && all.length >= MAX_ACCOUNTS) return { ok: false, errors: { form: "tooMany" } };
  if (input.isActive) {
    const clash = methodClash(input.methods, all, id);
    if (clash) return { ok: false, errors: { methods: `clash:${clash}` } };
  }
  const number = input.accountNo ? { accountNoSealed: seal(input.accountNo), accountLast4: input.accountNo.slice(-4) } : {};
  const data = {
    kind: input.kind, name: input.name, bankName: input.bankName, branch: input.branch, ...number,
    openingBalance: new Prisma.Decimal(input.openingBalance), openingDate: dateOnly(input.openingDate), methods: input.methods, isActive: input.isActive,
  };
  // readable, and never the number (only its last 4 digits)
  const shown = (a: { name: string; kind: string; bankName: string | null; branch: string | null; accountLast4?: string | null; openingBalance: string; openingDate: string; methods: string[]; isActive: boolean }) =>
    ({ name: a.name, kind: a.kind, bank: a.bankName, branch: a.branch, last4: a.accountLast4 ?? null, opening: a.openingBalance, openingDate: a.openingDate, methods: a.methods.join(", "), isActive: a.isActive });
  return sdb.$transaction(async (tx) => {
    if (id) {
      const before = (await listAccountsTx(tx)).find((a) => a.id === id)!;
      await tx.financeAccount.updateMany({ where: { id }, data });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "FinanceAccount", entityId: id, before: shown(before), after: shown({ ...input, accountLast4: number.accountLast4 ?? before.accountLast4 }) });
      return { ok: true as const, id };
    }
    const last = await tx.financeAccount.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const a = await tx.financeAccount.create({ data: { schoolId, ...data, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "FinanceAccount", entityId: a.id, after: shown({ ...input, accountLast4: number.accountLast4 ?? null }) });
    return { ok: true as const, id: a.id };
  });
}

async function listAccountsTx(tx: Pick<SchoolDb, "financeAccount">) {
  const rows = await tx.financeAccount.findMany({ select });
  return rows.map((r) => ({ ...r, openingBalance: amountText(r.openingBalance), openingDate: ymdOf(r.openingDate), methods: methodsOf(r.methods) }));
}

const sum = (v: { _sum: { amount: Prisma.Decimal | null } }) => (v._sum.amount ? amountText(v._sum.amount) : "0.00");

/** Each account's balance at the end of `today`, with what made it; and the methods no account takes. */
export async function accountBalances(sdb: SchoolDb, today: string) {
  const accounts = await listAccounts(sdb);
  const end = dhakaDayEnd(today);
  const rows = await Promise.all(
    accounts.map(async (a) => {
      const from = dhakaDayStart(a.openingDate);
      const fromDay = dateOnly(a.openingDate);
      const toDay = dateOnly(today);
      const [fees, spentOwn, spentByMethod, tin, tout, inOwn, inByMethod] = await Promise.all([
        a.methods.length ? sdb.payment.aggregate({ where: { status: "VALID", method: { in: a.methods }, paidAt: { gte: from, lte: end } }, _sum: { amount: true } }) : null,
        sdb.expense.aggregate({ where: { status: "VALID", approval: "APPROVED", accountId: a.id, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }),
        a.methods.length ? sdb.expense.aggregate({ where: { status: "VALID", approval: "APPROVED", accountId: null, method: { in: a.methods }, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }) : null,
        sdb.accountTransfer.aggregate({ where: { status: "VALID", toId: a.id, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }),
        sdb.accountTransfer.aggregate({ where: { status: "VALID", fromId: a.id, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }),
        // T21.3: other income — into this account, or by its method
        sdb.otherIncome.aggregate({ where: { status: "VALID", accountId: a.id, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }),
        a.methods.length ? sdb.otherIncome.aggregate({ where: { status: "VALID", accountId: null, method: { in: a.methods }, date: { gte: fromDay, lte: toDay } }, _sum: { amount: true } }) : null,
      ]);
      const parts = {
        opening: a.openingBalance,
        feesIn: fees ? sum(fees) : "0.00",
        incomeIn: fromPaisa(toPaisa(sum(inOwn)) + toPaisa(inByMethod ? sum(inByMethod) : "0.00")),
        expensesOut: fromPaisa(toPaisa(sum(spentOwn)) + toPaisa(spentByMethod ? sum(spentByMethod) : "0.00")),
        transfersIn: sum(tin),
        transfersOut: sum(tout),
      };
      return { ...a, ...parts, balance: balanceOf(parts) };
    }),
  );
  // Money whose method no switched-on account takes (and expenses naming no account): it is in no balance.
  const taken = new Set(accounts.filter((a) => a.isActive).flatMap((a) => a.methods));
  const [paid, spent, got] = await Promise.all([
    sdb.payment.groupBy({ by: ["method"], where: { status: "VALID" }, _count: { _all: true } }),
    sdb.expense.groupBy({ by: ["method"], where: { status: "VALID", approval: "APPROVED", accountId: null }, _count: { _all: true } }),
    sdb.otherIncome.groupBy({ by: ["method"], where: { status: "VALID", accountId: null }, _count: { _all: true } }),
  ]);
  const unassigned = [...new Set([...paid, ...spent, ...got].map((g) => g.method).filter((m) => !taken.has(m)))];
  return { accounts: rows, unassigned };
}

type TransferResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** Money moved between two of the school's switched-on accounts (both checked through sdb). */
export async function addTransfer(sdb: SchoolDb, schoolId: number, input: TransferInput, actorId: number): Promise<TransferResult> {
  const both = await sdb.financeAccount.findMany({ where: { id: { in: [input.fromId, input.toId] }, isActive: true }, select: { id: true, name: true } });
  const from = both.find((a) => a.id === input.fromId);
  const to = both.find((a) => a.id === input.toId);
  if (!from) return { ok: false, errors: { fromId: "account" } };
  if (!to) return { ok: false, errors: { toId: "account" } };
  await sdb.$transaction(async (tx) => {
    const t = await tx.accountTransfer.create({ data: { schoolId, fromId: from.id, toId: to.id, amount: new Prisma.Decimal(input.amount), date: dateOnly(input.date), note: input.note, createdById: actorId } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "AccountTransfer", entityId: t.id, after: { from: from.name, to: to.name, amount: input.amount, date: input.date, note: input.note } });
  });
  return { ok: true };
}

export async function voidTransfer(sdb: SchoolDb, schoolId: number, id: number, rawReason: string, actorId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const reason = cleanReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const t = await sdb.accountTransfer.findFirst({ where: { id }, select: { status: true, amount: true, date: true, from: { select: { name: true } }, to: { select: { name: true } } } });
  if (!t) return { ok: false, error: "notFound" };
  if (t.status === "VOID") return { ok: false, error: "alreadyVoid" };
  return sdb.$transaction(async (tx) => {
    const n = await tx.accountTransfer.updateMany({ where: { id, status: "VALID" }, data: { status: "VOID", voidReason: reason, voidedById: actorId, voidedAt: new Date() } });
    if (n.count !== 1) return { ok: false as const, error: "alreadyVoid" };
    await audit(tx, { schoolId, userId: actorId, action: "VOID", entity: "AccountTransfer", entityId: id, before: { status: "VALID" }, after: { status: "VOID", reason, from: t.from.name, to: t.to.name, amount: amountText(t.amount), date: ymdOf(t.date) } });
    return { ok: true as const };
  });
}

/** The latest transfers (newest first). */
export async function recentTransfers(sdb: SchoolDb, take = 30) {
  const rows = await sdb.accountTransfer.findMany({
    orderBy: [{ date: "desc" }, { id: "desc" }], take,
    select: { id: true, amount: true, date: true, note: true, status: true, voidReason: true, from: { select: { name: true } }, to: { select: { name: true } } },
  });
  return rows.map((r) => ({ ...r, amount: amountText(r.amount), date: ymdOf(r.date), from: r.from.name, to: r.to.name }));
}

/** The switched-on accounts, for a form (an expense's account). */
export function activeAccounts(sdb: SchoolDb) {
  return sdb.financeAccount.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, name: true, accountLast4: true } });
}
