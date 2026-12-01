// What the library charges (T16.3 card fees, T16.5 late fines): a student's on their fee bill
// (fee type "Library Fee", made the first time; paid at the counter with the usual receipt), a
// staff member's in their library dues (accounts marks them paid). Logged. The librarian never
// takes the money. Inside the caller's transaction.
import "server-only";
import { dateOnly } from "@/lib/dates";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { toPaisa } from "@/server/services/fees";

export type Tx = Parameters<Parameters<SchoolDb["$transaction"]>[0]>[0];
export type ChargeHolder = { studentId: number } | { staffId: number };
export type Charged = "billed" | "due" | "none" | "noBill";

/** The fee type a student's library charges are billed under. */
export const LIBRARY_FEE_TYPE = { nameBn: "লাইব্রেরি ফি", nameEn: "Library Fee" } as const;

/**
 * One charge. Nothing when the amount is 0. A student is billed on this year's enrollment; without
 * one there is no bill ("noBill"). Returns how it went and the bill's id (a student's).
 */
export async function chargeLibrary(
  tx: Tx, schoolId: number, actorId: number, h: ChargeHolder,
  c: { kind: "CARD_FEE" | "LOST_CARD" | "FINE"; description: string; amount: string; label: string; cardId?: number | null; loanId?: number | null },
  today: string,
): Promise<{ charged: Charged; invoiceId: number | null }> {
  if (toPaisa(c.amount) <= 0) return { charged: "none", invoiceId: null };
  if ("staffId" in h) {
    const d = await tx.libraryDue.create({ data: { schoolId, staffId: h.staffId, kind: c.kind, description: c.description, amount: c.amount, cardId: c.cardId ?? null, loanId: c.loanId ?? null, createdById: actorId }, select: { id: true } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "LibraryDue", entityId: d.id, after: { staff: c.label, description: c.description, amount: amountText(c.amount) } });
    return { charged: "due", invoiceId: null };
  }
  const e = await tx.enrollment.findFirst({ where: { studentId: h.studentId, status: "ACTIVE", session: { isCurrent: true } }, select: { id: true, sessionId: true } });
  if (!e) return { charged: "noBill", invoiceId: null };
  const type =
    (await tx.feeType.findFirst({ where: { nameEn: LIBRARY_FEE_TYPE.nameEn }, select: { id: true } })) ??
    (await tx.feeType.create({ data: { schoolId, nameBn: LIBRARY_FEE_TYPE.nameBn, nameEn: LIBRARY_FEE_TYPE.nameEn, frequency: "ONE_TIME" }, select: { id: true } }));
  const inv = await tx.invoice.create({
    data: {
      schoolId, enrollmentId: e.id, sessionId: e.sessionId, feeTypeId: type.id, title: c.description, dueDate: dateOnly(today), totalAmount: c.amount,
      lines: { create: [{ type: "FEE", description: c.description, amount: c.amount, createdById: actorId }] },
    },
    select: { id: true },
  });
  await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Invoice", entityId: inv.id, after: { student: c.label, title: c.description, amount: amountText(c.amount) } });
  return { charged: "billed", invoiceId: inv.id };
}
