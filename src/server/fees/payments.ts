// Taking a payment (ACCOUNTANT / ADMIN, US-6.6): the database side of services/payments.ts.
// Always called with `sdb`. One payment = one receipt (R-2026-00001), split over the chosen
// invoices: late fee first, then the oldest month. Rules:
//   - the receipt number comes from the school's counter inside the same transaction
//     (no gaps, no duplicates — src/server/db/counters.ts)
//   - mobile banking / bank needs the transaction ID; cash doesn't
//   - two cashiers taking the same month at the same moment: each invoice is only updated if
//     its paid amount is still what we read; otherwise everything is rolled back ("changed")
//   - months to come can be billed and paid in advance (`advance`), only in full
import "server-only";
import { currentMonth, isUpcoming } from "./upcoming";
import { advanceMonths } from "./invoices";
import { Prisma, type PaymentMethod } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { amountText, parseAmount } from "@/lib/money";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa, type PlannedInvoice } from "@/server/services/fees";
import { ONLINE_METHODS, PAYMENT_METHODS, allocatePayment, formatReceiptNo, invoiceDue, invoiceStatus, receiptCounterKey } from "@/server/services/payments";

export { PAYMENT_METHODS };

/**
 * A student's open invoices (oldest first) with what is still owed on each. `upcoming`: a month
 * after `month` (paid in advance, then the receipt voided) — not owed yet, but can still be paid.
 */
export async function openInvoices(sdb: SchoolDb, enrollmentId: number, month = currentMonth()) {
  const rows = await sdb.invoice.findMany({
    where: { enrollmentId, status: { in: ["UNPAID", "PARTIAL"] } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: { id: true, title: true, dueDate: true, totalAmount: true, paidAmount: true, status: true, feeTypeId: true, periodYear: true, periodMonth: true, lines: { select: { type: true, amount: true, description: true } } },
  });
  return rows.map((r) => {
    const lines = r.lines.map((l) => ({ ...l, amount: amountText(l.amount) }));
    return { ...r, dueDate: ymdOf(r.dueDate), totalAmount: amountText(r.totalAmount), paidAmount: amountText(r.paidAmount), lines, ...invoiceDue(lines, amountText(r.paidAmount)), upcoming: isUpcoming(r, month) };
  });
}
export type OpenInvoice = Awaited<ReturnType<typeof openInvoices>>[number];

export type CollectInput = {
  enrollmentId: number;
  invoiceIds: number[];
  amount: string; // as typed
  method: string;
  trxId: string;
  paidOn: string; // "YYYY-MM-DD", today unless an earlier day's receipt is entered late
  /** months billed and paid in advance now: "feeTypeId:YYYY-MM" keys from advanceMonths() */
  advance?: string[];
};

export type CollectResult =
  | { ok: true; paymentId: number; receiptNo: string; amount: string; allocations: { invoiceId: number; amount: string }[] }
  | { ok: false; error: string; due?: string };

class Changed extends Error {}

/**
 * @param opts.online a guardian's verified online payment (fees/online.ts): its gateway method is
 *   allowed (the office can't choose those), and the audit row says so.
 */
export async function collectPayment(sdb: SchoolDb, schoolId: number, input: CollectInput, actorId: number, today: string, opts: { online?: boolean } = {}): Promise<CollectResult> {
  const amount = parseAmount(input.amount);
  if (!amount || toPaisa(amount) <= 0) return { ok: false, error: "amount" };
  const methods: readonly string[] = opts.online ? ONLINE_METHODS : PAYMENT_METHODS;
  if (!methods.includes(input.method)) return { ok: false, error: "method" };
  const method = input.method as PaymentMethod;
  const trxId = input.trxId.trim().slice(0, 50);
  if (method !== "CASH" && !trxId) return { ok: false, error: "trxId" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) || input.paidOn > today) return { ok: false, error: "paidOn" };
  const advanceKeys = [...new Set(input.advance ?? [])];
  if (input.invoiceIds.length === 0 && advanceKeys.length === 0) return { ok: false, error: "noInvoices" };

  const enrollment = await sdb.enrollment.findUnique({ where: { id: input.enrollmentId }, select: { id: true, sessionId: true, student: { select: { nameEn: true, studentCode: true } } } });
  if (!enrollment) return { ok: false, error: "student" };
  const open = (await openInvoices(sdb, enrollment.id)).filter((i) => input.invoiceIds.includes(i.id));
  // Every chosen invoice must be this student's and still open.
  if (open.length !== new Set(input.invoiceIds).size) return { ok: false, error: "changed" };

  // Months in advance: billed now, from the same plan as the monthly job, and only paid in full
  // (a month to come is never left half-paid).
  let ahead: PlannedInvoice[] = [];
  if (advanceKeys.length) {
    if (opts.online) return { ok: false, error: "changed" };
    const offered = new Map((await advanceMonths(sdb, enrollment.id, today.slice(0, 7))).flatMap((f) => f.months.map((m) => [m.key, m.invoice] as const)));
    if (advanceKeys.some((k) => !offered.has(k))) return { ok: false, error: "changed" };
    ahead = advanceKeys.map((k) => offered.get(k)!);
    const full = open.reduce((t, i) => t + toPaisa(i.due), 0) + ahead.reduce((t, i) => t + toPaisa(i.total), 0);
    if (toPaisa(amount) !== full) return { ok: false, error: "advanceFull", due: fromPaisa(full) };
  }
  const planned = ahead.length ? null : allocatePayment(open, amount);
  if (planned && !planned.ok) return { ok: false, error: planned.error, due: planned.due };

  const year = Number(input.paidOn.slice(0, 4));
  try {
    const result = await sdb.$transaction(async (tx) => {
      // the advance months' invoices first, so the money can go to them
      const made: OpenInvoice[] = [];
      for (const i of ahead) {
        try {
          const inv = await tx.invoice.create({
            data: {
              schoolId, sessionId: enrollment.sessionId, enrollmentId: enrollment.id, feeTypeId: i.feeTypeId, periodYear: i.periodYear, periodMonth: i.periodMonth,
              title: i.title, dueDate: dateOnly(i.dueDate), totalAmount: new Prisma.Decimal(i.total), status: "UNPAID",
              lines: { create: i.lines.map((l) => ({ type: l.type, description: l.description, amount: new Prisma.Decimal(l.amount) })) },
            },
            select: { id: true },
          });
          made.push({
            id: inv.id, title: i.title, dueDate: i.dueDate, totalAmount: i.total, paidAmount: "0.00", status: "UNPAID", feeTypeId: i.feeTypeId,
            periodYear: i.periodYear, periodMonth: i.periodMonth, lines: i.lines, lateDue: "0.00", feeDue: i.total, due: i.total, upcoming: true,
          });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new Changed(); // billed meanwhile
          throw e;
        }
      }
      const all = [...open, ...made];
      const allocated = planned ?? allocatePayment(all, amount);
      if (!allocated.ok) throw new Changed();
      const plan = allocated;
      const receiptNo = formatReceiptNo(year, await nextNumber(tx, schoolId, receiptCounterKey(year)));
      const payment = await tx.payment.create({
        data: {
          schoolId, receiptNo, enrollmentId: enrollment.id, amount: new Prisma.Decimal(amount), method, trxId: trxId || null,
          // A receipt keeps the moment it was taken; an earlier day entered late gets that day.
          paidAt: input.paidOn === today ? new Date() : dateOnly(input.paidOn),
          collectedById: actorId,
          allocations: { create: plan.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: new Prisma.Decimal(a.amount), lateAmount: new Prisma.Decimal(a.late) })) },
        },
      });
      for (const a of plan.allocations) {
        const inv = all.find((i) => i.id === a.invoiceId)!;
        const paid = fromPaisa(toPaisa(inv.paidAmount) + toPaisa(a.amount));
        // Only if nobody paid this invoice since we read it.
        const n = await tx.invoice.updateMany({
          where: { id: inv.id, paidAmount: new Prisma.Decimal(inv.paidAmount) },
          data: { paidAmount: new Prisma.Decimal(paid), status: invoiceStatus(inv.totalAmount, paid) },
        });
        if (n.count !== 1) throw new Changed();
      }
      await audit(tx, {
        schoolId, userId: actorId, action: "CREATE", entity: "Payment", entityId: receiptNo,
        after: {
          student: `${enrollment.student.nameEn} (${enrollment.student.studentCode})`, amount, method, trxId: trxId || null, ...(opts.online ? { online: true } : {}),
          invoices: plan.allocations.map((a) => `${all.find((i) => i.id === a.invoiceId)!.title}: ${a.amount}`).join("; "),
          ...(made.length ? { advance: made.map((i) => i.title).join("; ") } : {}),
        },
      });
      return { paymentId: payment.id, receiptNo, allocations: plan.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount })) };
    });
    return { ok: true, ...result, amount };
  } catch (e) {
    if (e instanceof Changed) return { ok: false, error: "changed" };
    throw e;
  }
}
