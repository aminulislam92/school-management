// Other income and grants (T21.3), no database: the forms' rules and the receipt number.
import type { PaymentMethod } from "@prisma/client";
import { isYmd } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { ALL_METHODS } from "./accounts-schema";

export const INCOME_FIELDS = ["date", "headId", "amount", "method", "accountId", "grantId", "fromName", "fromPhone", "fromAddress", "note"] as const;
export type IncomeValues = Record<(typeof INCOME_FIELDS)[number], string>;
export type IncomeInput = {
  date: string; headId: number; amount: string; method: PaymentMethod; accountId: number | null; grantId: number | null;
  fromName: string; fromPhone: string | null; fromAddress: string | null; note: string | null;
};

const clean = (s: string, max: number) => s.trim().replace(/\s+/g, " ").slice(0, max);
const idOrNull = (s: string) => {
  const n = Number(s);
  return s && Number.isInteger(n) && n > 0 ? n : null;
};

/** Every problem at once (field → message key), or the cleaned entry (the ids are checked against the school later). */
export function parseIncomeForm(v: IncomeValues, today: string): { ok: true; data: IncomeInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isYmd(v.date) || v.date > today || v.date < "2000-01-01") errors.date = "date";
  const headId = idOrNull(v.headId);
  if (!headId) errors.headId = "headId";
  const amount = parseAmount(v.amount);
  if (!amount || Number(amount) <= 0) errors.amount = "amount";
  if (!(ALL_METHODS as readonly string[]).includes(v.method)) errors.method = "method";
  const fromName = clean(v.fromName, 120);
  if ([...fromName].length < 2) errors.fromName = "fromName";
  const fromPhone = v.fromPhone.replace(/[\s-]/g, "");
  if (fromPhone && !/^\+?\d{6,15}$/.test(fromPhone)) errors.fromPhone = "fromPhone";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      date: v.date, headId: headId!, amount: amount!, method: v.method as PaymentMethod, accountId: idOrNull(v.accountId), grantId: idOrNull(v.grantId),
      fromName, fromPhone: fromPhone || null, fromAddress: clean(v.fromAddress, 200) || null, note: clean(v.note, 300) || null,
    },
  };
}

/** "IN-2026-0007": the year of the entry's date and the next number in that year. */
export const incomeReceiptNo = (year: string, n: number) => `IN-${year}-${String(n).padStart(4, "0")}`;

export type GrantInput = { title: string; giver: string | null; purpose: string | null };

export function parseGrantForm(v: { title: string; giver: string; purpose: string }): { ok: true; data: GrantInput } | { ok: false; errors: Record<string, string> } {
  const title = clean(v.title, 120);
  if ([...title].length < 2) return { ok: false, errors: { title: "title" } };
  return { ok: true, data: { title, giver: clean(v.giver, 120) || null, purpose: clean(v.purpose, 300) || null } };
}
