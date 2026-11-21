// Taking a payment (US-6.6). Pure functions: no database, so every rule has a unit test.
//
//   - one payment can cover several invoices (months); a part payment is allowed
//   - the money goes to late fees first (of all the chosen invoices, oldest first),
//     then to the fees themselves, oldest month first
//   - never more than what is due: an overpayment is refused, not kept as credit
//   - an invoice is UNPAID (nothing paid), PARTIAL or PAID; a ৳0 invoice is PAID
import type { InvoiceStatus, PaymentMethod } from "@prisma/client";
import { fromPaisa, toPaisa, type Money } from "./fees";

/** Cash needs nothing more; every other method needs its transaction ID. */
export const PAYMENT_METHODS = ["CASH", "BKASH", "NAGAD", "ROCKET", "BANK", "OTHER"] as const satisfies readonly PaymentMethod[];
/** Paid by a guardian from the portal through the school's own gateway (never chosen by the office). */
export const ONLINE_METHODS = ["SSLCOMMERZ", "BKASH_PGW", "SPG"] as const satisfies readonly PaymentMethod[];

type LineLike = { type: string; amount: Money };

/** What is still owed on one invoice, split into late fee and fee (late fee is paid first). */
export function invoiceDue(lines: readonly LineLike[], paid: Money): { lateDue: Money; feeDue: Money; due: Money } {
  let fee = 0;
  let late = 0;
  for (const l of lines) {
    const p = toPaisa(l.amount);
    if (l.type === "FEE" || l.type === "DISCOUNT") fee += p;
    else late += p; // LATE_FEE (+) and LATE_FEE_WAIVER (−)
  }
  late = Math.max(0, late);
  fee = Math.max(0, fee);
  const paidP = toPaisa(paid);
  const lateDue = Math.max(0, late - paidP);
  const feeDue = Math.max(0, fee - Math.max(0, paidP - late));
  return { lateDue: fromPaisa(lateDue), feeDue: fromPaisa(feeDue), due: fromPaisa(lateDue + feeDue) };
}

/**
 * How much late fee can still be waived: the late fee charged (less earlier waivers), but
 * never more than what is still owed — money already taken is not given back. A late fee that
 * came after a payment can still be waived, even though payments count against late fee first.
 */
export function waivableLateFee(lines: readonly LineLike[], paid: Money): Money {
  let total = 0;
  let late = 0;
  for (const l of lines) {
    const p = toPaisa(l.amount);
    total += p;
    if (l.type === "LATE_FEE" || l.type === "LATE_FEE_WAIVER") late += p;
  }
  return fromPaisa(Math.max(0, Math.min(late, total - toPaisa(paid))));
}

export function invoiceStatus(total: Money, paid: Money): InvoiceStatus {
  const t = toPaisa(total);
  const p = toPaisa(paid);
  if (p >= t) return "PAID";
  return p > 0 ? "PARTIAL" : "UNPAID";
}

export type DueInvoice = { id: number; dueDate: string; lateDue: Money; feeDue: Money };
export type Allocation = { invoiceId: number; amount: Money; late: Money; fee: Money };

/**
 * Split `amount` over the chosen invoices: all late fees first (oldest first), then the fees
 * (oldest first). Refused when there is nothing to pay, the amount isn't above 0, or it is
 * more than what is due.
 */
export function allocatePayment(invoices: readonly DueInvoice[], amount: Money): { ok: true; allocations: Allocation[] } | { ok: false; error: "amount" | "nothingDue" | "tooMuch"; due?: Money } {
  let left = toPaisa(amount);
  if (left <= 0) return { ok: false, error: "amount" };
  const sorted = [...invoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  const due = sorted.reduce((s, i) => s + toPaisa(i.lateDue) + toPaisa(i.feeDue), 0);
  if (due === 0) return { ok: false, error: "nothingDue" };
  if (left > due) return { ok: false, error: "tooMuch", due: fromPaisa(due) };

  const late = new Map<number, number>();
  const fee = new Map<number, number>();
  for (const [part, owed] of [[late, "lateDue"], [fee, "feeDue"]] as const) {
    for (const i of sorted) {
      const take = Math.min(left, toPaisa(i[owed]));
      if (take > 0) part.set(i.id, take);
      left -= take;
    }
  }
  const allocations = sorted
    .map((i) => ({ id: i.id, late: late.get(i.id) ?? 0, fee: fee.get(i.id) ?? 0 }))
    .filter((a) => a.late + a.fee > 0)
    .map((a) => ({ invoiceId: a.id, amount: fromPaisa(a.late + a.fee), late: fromPaisa(a.late), fee: fromPaisa(a.fee) }));
  return { ok: true, allocations };
}

/** Receipt numbers run per school per year: R-2026-00001. Counter key "receipt:2026". */
export const receiptCounterKey = (year: number) => `receipt:${year}`;
export const formatReceiptNo = (year: number, n: number) => `R-${year}-${String(n).padStart(5, "0")}`;
