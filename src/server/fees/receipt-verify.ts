// A receipt's public check (/r/<code>): the QR printed on a receipt opens it, so anyone (a bank,
// another school, the guardian) can see the receipt is real and not void — no login.
// The code is "<paymentId>-<signature>": the signature is an HMAC of the school and the payment
// with AUTH_SECRET, so codes can't be guessed or counted through (no new column needed).
// Only the bare facts show: school, receipt number, date, amount, method, status, student name
// and class — never the guardian's phone or anything else.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";

const SIG_LEN = 12;

export function receiptSig(schoolId: number, paymentId: number, secret = process.env.AUTH_SECRET): string {
  if (!secret) throw new Error("AUTH_SECRET is missing. See .env.example.");
  return createHmac("sha256", secret).update(`receipt:${schoolId}:${paymentId}`).digest("base64url").slice(0, SIG_LEN);
}

export const receiptCode = (schoolId: number, paymentId: number) => `${paymentId}-${receiptSig(schoolId, paymentId)}`;

/** The payment id the code stands for, or null when the code is wrong (or another school's). */
export function paymentIdFromCode(schoolId: number, code: string, secret = process.env.AUTH_SECRET): number | null {
  const m = /^([1-9]\d{0,9})-([A-Za-z0-9_-]{12})$/.exec(code);
  if (!m) return null;
  const id = Number(m[1]);
  const want = Buffer.from(receiptSig(schoolId, id, secret));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? id : null;
}

/** What the public page shows, or null. */
export async function verifyReceipt(sdb: SchoolDb, schoolId: number, code: string) {
  const id = paymentIdFromCode(schoolId, code);
  if (!id) return null;
  const p = await sdb.payment.findUnique({
    where: { id },
    select: {
      receiptNo: true, amount: true, method: true, paidAt: true, status: true, voidedAt: true,
      enrollment: { select: { roll: true, session: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { nameBn: true, nameEn: true } } } },
    },
  });
  if (!p) return null;
  const e = p.enrollment;
  return {
    receiptNo: p.receiptNo, amount: amountText(p.amount), method: p.method, paidAt: p.paidAt, status: p.status, voidedAt: p.voidedAt,
    student: { nameBn: e.student.nameBn, nameEn: e.student.nameEn, class: e.class, section: e.section.name, roll: e.roll, session: e.session.name },
  };
}
export type VerifiedReceipt = NonNullable<Awaited<ReturnType<typeof verifyReceipt>>>;
