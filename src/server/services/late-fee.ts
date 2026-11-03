// Late-fee rules (US-6.5). Pure functions: no database, so every rule has a unit test.
//
//   - a rule belongs to a fee type: FIXED_ONCE (once, as soon as it's late), PER_DAY or
//     PER_MONTH (per day / per started month late), with an optional cap for the last two
//   - "late" means the day after the invoice's due date, in Dhaka calendar days
//   - an invoice has at most ONE late-fee line; the daily job keeps it at "what is owed by
//     today" — it is never mixed into the fee itself (a separate line, US-6.5)
//   - it stops growing once the fee itself is paid off, or once an admin has waived late fee
//     on that invoice (a waiver is final; otherwise the job would charge again the next day)
import type { LateFeeType } from "@prisma/client";
import { addMonths } from "@/lib/dates";
import { fromPaisa, toPaisa, type Money } from "./fees";

export type LateFeeRule = { type: LateFeeType; amount: Money; maxAmount: Money | null };

/** Whole days from `due` to `today` ("YYYY-MM-DD"); 0 or less = not late. */
export function daysLate(due: string, today: string): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * Started months late: 1 from the day after the due date, 2 once a full month has passed
 * since the due date, and so on. Due 10 Jan: 11 Jan–10 Feb → 1, 11 Feb–10 Mar → 2.
 */
export function monthsLate(due: string, today: string): number {
  if (today <= due) return 0;
  let n = 1;
  while (addMonths(due, n) < today) n++;
  return n;
}

/** The whole late fee owed by `today` for an invoice due on `due` (before any cap is reached, after it). */
export function lateFeeOwed(rule: LateFeeRule, due: string, today: string): Money {
  const days = daysLate(due, today);
  if (days <= 0) return "0.00";
  const each = toPaisa(rule.amount);
  let owed: number;
  if (rule.type === "FIXED_ONCE") owed = each;
  else if (rule.type === "PER_DAY") owed = each * days;
  else owed = each * monthsLate(due, today);
  // The cap applies to the growing kinds; a fixed one-off amount is its own limit.
  if (rule.type !== "FIXED_ONCE" && rule.maxAmount !== null) owed = Math.min(owed, toPaisa(rule.maxAmount));
  return fromPaisa(owed);
}

export type LateFeeState = {
  dueDate: string;
  /** What is still unpaid of the fee itself (fee − discount − what was paid towards it). */
  feeUnpaid: Money;
  /** The invoice's current late-fee line, "0.00" if none. */
  charged: Money;
  /** True once an admin has waived late fee on this invoice. */
  waived: boolean;
};

export type LateFeeDecision =
  | { action: "none"; why: "notLate" | "paid" | "waived" | "same" }
  | { action: "set"; amount: Money; change: Money };

/**
 * What the daily job should do with one invoice today: leave it, or set its late-fee line
 * to `amount` (`change` = how much it goes up). It never goes down by itself — a lower
 * amount only comes from an admin's waiver.
 */
export function lateFeeDecision(rule: LateFeeRule, s: LateFeeState, today: string): LateFeeDecision {
  if (daysLate(s.dueDate, today) <= 0) return { action: "none", why: "notLate" };
  if (s.waived) return { action: "none", why: "waived" };
  if (toPaisa(s.feeUnpaid) <= 0) return { action: "none", why: "paid" };
  const target = toPaisa(lateFeeOwed(rule, s.dueDate, today));
  const now = toPaisa(s.charged);
  if (target <= now) return { action: "none", why: "same" };
  return { action: "set", amount: fromPaisa(target), change: fromPaisa(target - now) };
}

/** Bangla line text: "বিলম্ব জরিমানা (১২ দিন)" / "(২ মাস)" / "" for a one-off. */
export function lateFeeLabel(rule: LateFeeRule, due: string, today: string): string {
  const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
  if (rule.type === "PER_DAY") return `বিলম্ব জরিমানা (${bn(daysLate(due, today))} দিন)`;
  if (rule.type === "PER_MONTH") return `বিলম্ব জরিমানা (${bn(monthsLate(due, today))} মাস)`;
  return "বিলম্ব জরিমানা";
}
