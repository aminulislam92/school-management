// The school's cash and bank accounts (T21.2), no database: the forms' rules and the balance sum.
// Shared by the pages, the actions and the tests.
import type { AccountKind, PaymentMethod } from "@prisma/client";
import { isYmd } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { fromPaisa, toPaisa } from "@/server/services/fees";

export const ACCOUNT_KINDS = ["CASH", "BANK", "MOBILE"] as const satisfies readonly AccountKind[];
/** Every way money comes in or goes out (the online gateways land in the school's bank or wallet). */
export const ALL_METHODS = ["CASH", "BKASH", "NAGAD", "ROCKET", "BANK", "OTHER", "SSLCOMMERZ", "BKASH_PGW", "SPG"] as const satisfies readonly PaymentMethod[];
export const MAX_ACCOUNTS = 20;

const clean = (s: string, max: number) => s.trim().replace(/\s+/g, " ").slice(0, max);

export type AccountValues = { kind: string; name: string; bankName: string; branch: string; accountNo: string; openingBalance: string; openingDate: string; methods: string[]; isActive: boolean };
export type AccountInput = {
  kind: AccountKind; name: string; bankName: string | null; branch: string | null;
  /** digits only; null = no number given (on an edit: keep the saved one) */
  accountNo: string | null;
  openingBalance: string; openingDate: string; methods: PaymentMethod[]; isActive: boolean;
};

/** Every problem at once (field → message key), or the cleaned account. */
export function parseAccountForm(v: AccountValues, today: string): { ok: true; data: AccountInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!(ACCOUNT_KINDS as readonly string[]).includes(v.kind)) errors.kind = "kind";
  const name = clean(v.name, 80);
  if ([...name].length < 2) errors.name = "name";
  const accountNo = v.accountNo.replace(/[\s-]/g, "");
  if (accountNo && !/^\d{4,30}$/.test(accountNo)) errors.accountNo = "accountNo";
  const opening = v.openingBalance.trim() === "" ? "0.00" : parseAmount(v.openingBalance);
  if (!opening) errors.openingBalance = "openingBalance";
  if (!isYmd(v.openingDate) || v.openingDate > today || v.openingDate < "2000-01-01") errors.openingDate = "openingDate";
  const methods = [...new Set(v.methods)].filter((m): m is PaymentMethod => (ALL_METHODS as readonly string[]).includes(m));
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      kind: v.kind as AccountKind, name, bankName: clean(v.bankName, 80) || null, branch: clean(v.branch, 80) || null,
      accountNo: accountNo || null, openingBalance: opening!, openingDate: v.openingDate, methods, isActive: v.isActive,
    },
  };
}

/** A method another switched-on account already takes (each method's money lands in one place). */
export function methodClash(methods: readonly string[], others: readonly { id: number; isActive: boolean; methods: unknown }[], self: number | null): string | null {
  for (const o of others) {
    if (o.id === self || !o.isActive || !Array.isArray(o.methods)) continue;
    const hit = methods.find((m) => (o.methods as string[]).includes(m));
    if (hit) return hit;
  }
  return null;
}

export type TransferInput = { fromId: number; toId: number; amount: string; date: string; note: string | null };

export function parseTransferForm(v: { fromId: string; toId: string; amount: string; date: string; note: string }, today: string): { ok: true; data: TransferInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const fromId = Number(v.fromId);
  const toId = Number(v.toId);
  if (!Number.isInteger(fromId) || fromId <= 0) errors.fromId = "account";
  if (!Number.isInteger(toId) || toId <= 0) errors.toId = "account";
  else if (toId === fromId) errors.toId = "same";
  const amount = parseAmount(v.amount);
  if (!amount || Number(amount) <= 0) errors.amount = "amount";
  if (!isYmd(v.date) || v.date > today || v.date < "2000-01-01") errors.date = "date";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { fromId, toId, amount: amount!, date: v.date, note: clean(v.note, 200) || null } };
}

/** An account's balance: opening + money in − money out (all "1500.00" text, summed in paisa). */
export function balanceOf(p: { opening: string; feesIn: string; incomeIn: string; expensesOut: string; transfersIn: string; transfersOut: string }) {
  const sum = toPaisa(p.opening) + toPaisa(p.feesIn) + toPaisa(p.incomeIn) - toPaisa(p.expensesOut) + toPaisa(p.transfersIn) - toPaisa(p.transfersOut);
  return fromPaisa(sum);
}
