// Months to come (advance fees): a monthly invoice for a month after this one is "upcoming".
// It can be billed and paid in advance at the office (collectPayment's `advance`), but it is
// never counted as owed — not in dues, reports, the portal, the TC check or a receipt's total due —
// until its month comes. (An advance receipt that is voided leaves such an invoice unpaid.)
import type { Prisma } from "@prisma/client";
import { toDhakaYmd } from "@/lib/dates";

/** "2026-11" in Dhaka. Call after the request is dynamic (a page that read the session). */
export const currentMonth = () => toDhakaYmd(new Date()).slice(0, 7);

const parts = (month: string) => [Number(month.slice(0, 4)), Number(month.slice(5, 7))] as const;

/** Invoices whose month has come by `month` ("YYYY-MM"), and every invoice that isn't monthly. */
export function billedBy(month: string): Prisma.InvoiceWhereInput {
  const [y, m] = parts(month);
  return { OR: [{ periodYear: null }, { periodMonth: null }, { periodYear: { lt: y } }, { periodYear: y, periodMonth: { lte: m } }] };
}

export function isUpcoming(i: { periodYear: number | null; periodMonth: number | null }, month: string): boolean {
  if (i.periodYear == null || i.periodMonth == null) return false;
  const [y, m] = parts(month);
  return i.periodYear > y || (i.periodYear === y && i.periodMonth > m);
}
