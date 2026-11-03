// Putting fee mistakes right (ADMIN only). Nothing is ever deleted:
//   - voidPayment (US-6.7): a wrong receipt is marked VOID with a reason; what it paid is taken
//     back off its invoices (they become UNPAID / PARTIAL again). The receipt number stays used.
//   - waiveLateFee (US-6.5): all or part of an invoice's late fee is forgiven with a
//     reason — a negative LATE_FEE_WAIVER line. After a waiver the daily job leaves that
//     invoice's late fee alone (src/server/fees/late-fees-job.ts).
// Both are logged in AuditLog in the same transaction, and both refuse (rolled back, "changed")
// when someone else changed the same receipt or invoice at the same moment.
import "server-only";
import { Prisma } from "@prisma/client";
import { amountText, parseAmount } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { invoiceStatus, waivableLateFee } from "@/server/services/payments";

export const REASON_MIN = 3;
export const REASON_MAX = 200;

/** The reason box: trimmed; null when too short. */
export function cleanReason(raw: string): string | null {
  const r = raw.trim().replace(/\s+/g, " ").slice(0, REASON_MAX);
  return r.length >= REASON_MIN ? r : null;
}

class Changed extends Error {}

export type CorrectionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; max?: string };

export async function voidPayment(sdb: SchoolDb, schoolId: number, paymentId: number, rawReason: string, actorId: number): Promise<CorrectionResult<{ receiptNo: string }>> {
  const reason = cleanReason(rawReason);
  if (!reason) return { ok: false, error: "reason" };
  const p = await sdb.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, receiptNo: true, status: true, amount: true,
      allocations: { select: { amount: true, invoice: { select: { id: true, title: true, totalAmount: true, paidAmount: true, status: true } } } },
    },
  });
  if (!p) return { ok: false, error: "notFound" };
  if (p.status === "VOID") return { ok: false, error: "alreadyVoid" };

  try {
    await sdb.$transaction(async (tx) => {
      const n = await tx.payment.updateMany({
        where: { id: p.id, status: "VALID" },
        data: { status: "VOID", voidReason: reason, voidedById: actorId, voidedAt: new Date() },
      });
      if (n.count !== 1) throw new Changed();
      for (const a of p.allocations) {
        const inv = a.invoice;
        const paid = fromPaisa(Math.max(0, toPaisa(amountText(inv.paidAmount)) - toPaisa(amountText(a.amount))));
        // Only if nobody paid / voided on this invoice since we read it.
        const m = await tx.invoice.updateMany({
          where: { id: inv.id, paidAmount: inv.paidAmount },
          data: { paidAmount: new Prisma.Decimal(paid), status: inv.status === "CANCELLED" ? "CANCELLED" : invoiceStatus(amountText(inv.totalAmount), paid) },
        });
        if (m.count !== 1) throw new Changed();
      }
      await audit(tx, {
        schoolId, userId: actorId, action: "VOID", entity: "Payment", entityId: p.receiptNo,
        before: { status: "VALID" },
        after: {
          status: "VOID", reason, amount: amountText(p.amount),
          invoices: p.allocations.map((a) => `${a.invoice.title}: −${amountText(a.amount)}`).join("; "),
        },
      });
    });
  } catch (e) {
    if (e instanceof Changed) return { ok: false, error: "changed" };
    throw e;
  }
  return { ok: true, receiptNo: p.receiptNo };
}

/** The most of this invoice's late fee that can be waived now (services/payments.ts). */
export function waivableOf(lines: { type: string; amount: { toFixed(n: number): string } }[], paid: { toFixed(n: number): string }) {
  return waivableLateFee(lines.map((l) => ({ type: l.type, amount: amountText(l.amount) })), amountText(paid));
}

/** Waive `rawAmount` (empty = all of it) of the unpaid late fee. */
export async function waiveLateFee(
  sdb: SchoolDb, schoolId: number, invoiceId: number, rawAmount: string, rawReason: string, actorId: number,
): Promise<CorrectionResult<{ waived: string; invoiceTitle: string }>> {
  const reason = cleanReason(rawReason);
  const inv = await sdb.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true, title: true, status: true, totalAmount: true, paidAmount: true,
      lines: { select: { type: true, amount: true } },
      enrollment: { select: { student: { select: { nameEn: true, studentCode: true } } } },
    },
  });
  if (!inv) return { ok: false, error: "notFound" };
  const max = inv.status === "CANCELLED" ? "0.00" : waivableOf(inv.lines, inv.paidAmount);
  if (toPaisa(max) === 0) return { ok: false, error: "nothingToWaive" };
  const amount = rawAmount.trim() === "" ? max : parseAmount(rawAmount);
  if (!amount || toPaisa(amount) <= 0) return { ok: false, error: "amount", max };
  if (toPaisa(amount) > toPaisa(max)) return { ok: false, error: "tooMuch", max };
  if (!reason) return { ok: false, error: "reason", max };

  const total = fromPaisa(toPaisa(amountText(inv.totalAmount)) - toPaisa(amount));
  try {
    await sdb.$transaction(async (tx) => {
      // Only if the invoice is as we read it (no payment, waiver or late-fee run in between).
      const n = await tx.invoice.updateMany({
        where: { id: inv.id, totalAmount: inv.totalAmount, paidAmount: inv.paidAmount },
        data: { totalAmount: new Prisma.Decimal(total), status: invoiceStatus(total, amountText(inv.paidAmount)) },
      });
      if (n.count !== 1) throw new Changed();
      await tx.invoiceLine.create({ data: { invoiceId: inv.id, type: "LATE_FEE_WAIVER", description: reason, reason, createdById: actorId, amount: new Prisma.Decimal(`-${amount}`) } });
      await audit(tx, {
        schoolId, userId: actorId, action: "WAIVE", entity: "Invoice", entityId: inv.id,
        before: { total: amountText(inv.totalAmount), waived: "0.00" },
        after: { total, waived: amount, reason, invoice: inv.title, student: `${inv.enrollment.student.nameEn} (${inv.enrollment.student.studentCode})` },
      });
    });
  } catch (e) {
    if (e instanceof Changed) return { ok: false, error: "changed" };
    throw e;
  }
  return { ok: true, waived: amount, invoiceTitle: inv.title };
}
