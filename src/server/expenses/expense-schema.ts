// Rules for the expense form (US-6.9). No database access, so the browser form can import it.
import type { PaymentMethod } from "@prisma/client";
import { isYmd } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { PAYMENT_METHODS } from "@/server/services/payments";

export const EXPENSE_FIELDS = ["date", "category", "description", "amount", "method", "voucherNo"] as const;
export type ExpenseValues = Record<(typeof EXPENSE_FIELDS)[number], string>;

/** Shown as suggestions under the category box (messages: expenses.suggestions.*); any text is allowed. */
export const CATEGORY_SUGGESTIONS = ["salary", "electricity", "water", "internet", "stationery", "rent", "repair", "cleaning", "event", "transport", "exam", "other"] as const;

export type ExpenseInput = { date: string; category: string; description: string | null; amount: string; method: PaymentMethod; voucherNo: string | null };

const clean = (s: string, max: number) => s.trim().replace(/\s+/g, " ").slice(0, max);

/** Every problem at once (field → message key), or the cleaned entry. */
export function parseExpenseForm(v: ExpenseValues, today: string): { ok: true; data: ExpenseInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isYmd(v.date) || v.date > today || v.date < "2000-01-01") errors.date = "date";
  const category = clean(v.category, 60);
  if (category.length < 2) errors.category = "category";
  const amount = parseAmount(v.amount);
  if (!amount || Number(amount) <= 0) errors.amount = "amount";
  if (!(PAYMENT_METHODS as readonly string[]).includes(v.method)) errors.method = "method";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: { date: v.date, category, description: clean(v.description, 200) || null, amount: amount!, method: v.method as PaymentMethod, voucherNo: clean(v.voucherNo, 40) || null },
  };
}

/** T21.4: does this expense wait for an approver? Over the limit, unless the one entering it may approve. */
export function needsApproval(amount: string, limit: string | null, approver: boolean): boolean {
  if (approver || limit === null) return false;
  const p = (m: string) => { const [w, f = ""] = m.split("."); return Number(w) * 100 + Number(f.padEnd(2, "0").slice(0, 2)); };
  return p(amount) > p(limit);
}
