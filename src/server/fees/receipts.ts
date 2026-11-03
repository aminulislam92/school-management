// Receipts (US-6.6): one payment as a receipt — on screen (/admin/fees/payments/[id]) and as
// a PDF (/api/pdf/receipt/[paymentId], A5 or 80 mm thermal) — and the list of receipts.
// A receipt never changes after it is made: it shows what this payment paid on which
// invoice, not what is owed today (late fees may have grown since).
import "server-only";
import type { Prisma } from "@prisma/client";
import { dhakaDayEnd, dhakaDayStart, ymdOf } from "@/lib/dates";
import { toEnglishDigits } from "@/lib/bangla";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { fileDataUri } from "@/server/storage/data-uri";

const personName = (u: { email: string | null; phone: string | null; staff: { nameBn: string | null; nameEn: string } | null }) => ({
  nameBn: u.staff?.nameBn || u.staff?.nameEn || u.email || u.phone || "",
  nameEn: u.staff?.nameEn || u.email || u.phone || "",
});
const USER = { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;

/** Everything a receipt shows, or null when it isn't this school's. `withLogo` for PDFs. */
export async function receiptData(sdb: SchoolDb, paymentId: number, { withLogo = false } = {}) {
  const p = await sdb.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, receiptNo: true, amount: true, method: true, trxId: true, paidAt: true, createdAt: true,
      status: true, voidReason: true, voidedAt: true,
      collectedBy: USER,
      voidedBy: USER,
      allocations: {
        orderBy: [{ invoice: { dueDate: "asc" } }, { invoiceId: "asc" }],
        select: { amount: true, invoice: { select: { id: true, title: true, dueDate: true } } },
      },
      enrollment: {
        select: {
          id: true, roll: true,
          session: { select: { name: true } },
          class: { select: { nameBn: true, nameEn: true } },
          section: { select: { name: true } },
          group: { select: { nameBn: true, nameEn: true } },
          student: {
            select: {
              id: true, studentCode: true, nameBn: true, nameEn: true,
              guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { guardian: { select: { name: true, phone: true } } } },
            },
          },
        },
      },
    },
  });
  if (!p) return null;
  // sdb limits School to this school's own row.
  const school = await sdb.school.findFirstOrThrow({
    select: { nameBn: true, nameEn: true, eiin: true, phone: true, email: true, addressLine: true, upazila: true, district: true, logoUrl: true },
  });
  const e = p.enrollment;
  return {
    school: {
      nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone, email: school.email,
      address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "),
      logo: withLogo ? await fileDataUri(school.logoUrl) : null,
    },
    payment: {
      id: p.id, receiptNo: p.receiptNo, amount: amountText(p.amount), method: p.method, trxId: p.trxId, paidAt: p.paidAt, createdAt: p.createdAt,
      status: p.status, voidReason: p.voidReason, voidedAt: p.voidedAt,
      collectedBy: personName(p.collectedBy), voidedBy: p.voidedBy ? personName(p.voidedBy) : null,
    },
    lines: p.allocations.map((a) => ({ invoiceId: a.invoice.id, title: a.invoice.title, dueDate: ymdOf(a.invoice.dueDate), amount: amountText(a.amount) })),
    student: {
      id: e.student.id, enrollmentId: e.id, studentCode: e.student.studentCode, nameBn: e.student.nameBn, nameEn: e.student.nameEn,
      session: e.session.name, class: e.class, section: e.section.name, group: e.group, roll: e.roll,
      guardian: e.student.guardians[0]?.guardian ?? null,
    },
  };
}
export type ReceiptData = NonNullable<Awaited<ReturnType<typeof receiptData>>>;

export const RECEIPT_LIST_LIMIT = 200;

/**
 * Receipts of one day (Dhaka time), newest first, or — with a search — any day: a receipt
 * number (R-2026-00012, or just 12) or a Student ID. The total counts valid receipts only.
 */
export async function listReceipts(sdb: SchoolDb, { day, q }: { day: string; q: string }) {
  const term = toEnglishDigits(q).trim().toUpperCase();
  let where: Prisma.PaymentWhereInput;
  const code = /^(\d{4})-(\d{1,6})$/.exec(term);
  if (/^\d{1,6}$/.test(term)) {
    where = { receiptNo: { endsWith: `-${term.padStart(5, "0")}` } }; // "12" → R-YYYY-00012, any year
  } else if (code) {
    where = { enrollment: { student: { studentCode: `${code[1]}-${code[2].padStart(4, "0")}` } } }; // a Student ID
  } else if (term) {
    where = { receiptNo: { contains: term } }; // R-2026-00012, or part of it
  } else {
    where = { paidAt: { gte: dhakaDayStart(day), lte: dhakaDayEnd(day) } };
  }
  const rows = await sdb.payment.findMany({
    where,
    orderBy: [{ paidAt: "desc" }, { id: "desc" }],
    take: RECEIPT_LIST_LIMIT + 1,
    select: {
      id: true, receiptNo: true, amount: true, method: true, trxId: true, paidAt: true, status: true,
      collectedBy: USER,
      enrollment: { select: { roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { studentCode: true, nameBn: true, nameEn: true } } } },
    },
  });
  const shown = rows.slice(0, RECEIPT_LIST_LIMIT).map((r) => ({ ...r, amount: amountText(r.amount), collectedBy: personName(r.collectedBy) }));
  const valid = shown.filter((r) => r.status === "VALID");
  return {
    rows: shown,
    more: rows.length > RECEIPT_LIST_LIMIT,
    count: valid.length,
    total: fromPaisa(valid.reduce((s, r) => s + toPaisa(r.amount), 0)),
  };
}
