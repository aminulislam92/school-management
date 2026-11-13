// Taking a payment (ACCOUNTANT / ADMIN, US-6.6): the database side of services/payments.ts.
// Always called with `sdb`. One payment = one receipt (R-2026-00001), split over the chosen
// invoices: late fee first, then the oldest month. Rules:
//   - the receipt number comes from the school's counter inside the same transaction
//     (no gaps, no duplicates — src/server/db/counters.ts)
//   - mobile banking / bank needs the transaction ID; cash doesn't
//   - two cashiers taking the same month at the same moment: each invoice is only updated if
//     its paid amount is still what we read; otherwise everything is rolled back ("changed")
import "server-only";
import { Prisma, type PaymentMethod } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { amountText, parseAmount } from "@/lib/money";
import { audit } from "@/server/audit";
import { nextNumber } from "@/server/db/counters";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { ONLINE_METHODS, PAYMENT_METHODS, allocatePayment, formatReceiptNo, invoiceDue, invoiceStatus, receiptCounterKey } from "@/server/services/payments";

export { PAYMENT_METHODS };

/** A student's open invoices (oldest first) with what is still owed on each. */
export async function openInvoices(sdb: SchoolDb, enrollmentId: number) {
  const rows = await sdb.invoice.findMany({
    where: { enrollmentId, status: { in: ["UNPAID", "PARTIAL"] } },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: { id: true, title: true, dueDate: true, totalAmount: true, paidAmount: true, status: true, feeTypeId: true, lines: { select: { type: true, amount: true, description: true } } },
  });
  return rows.map((r) => {
    const lines = r.lines.map((l) => ({ ...l, amount: amountText(l.amount) }));
    return { ...r, dueDate: ymdOf(r.dueDate), totalAmount: amountText(r.totalAmount), paidAmount: amountText(r.paidAmount), lines, ...invoiceDue(lines, amountText(r.paidAmount)) };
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
  if (input.invoiceIds.length === 0) return { ok: false, error: "noInvoices" };

  const enrollment = await sdb.enrollment.findUnique({ where: { id: input.enrollmentId }, select: { id: true, student: { select: { nameEn: true, studentCode: true } } } });
  if (!enrollment) return { ok: false, error: "student" };
  const open = (await openInvoices(sdb, enrollment.id)).filter((i) => input.invoiceIds.includes(i.id));
  // Every chosen invoice must be this student's and still open.
  if (open.length !== new Set(input.invoiceIds).size) return { ok: false, error: "changed" };
  const plan = allocatePayment(open, amount);
  if (!plan.ok) return { ok: false, error: plan.error, due: plan.due };

  const year = Number(input.paidOn.slice(0, 4));
  try {
    const result = await sdb.$transaction(async (tx) => {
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
        const inv = open.find((i) => i.id === a.invoiceId)!;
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
          invoices: plan.allocations.map((a) => `${open.find((i) => i.id === a.invoiceId)!.title}: ${a.amount}`).join("; "),
        },
      });
      return { paymentId: payment.id, receiptNo };
    });
    return { ok: true, ...result, amount, allocations: plan.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: a.amount })) };
  } catch (e) {
    if (e instanceof Changed) return { ok: false, error: "changed" };
    throw e;
  }
}
