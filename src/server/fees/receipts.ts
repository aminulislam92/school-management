// Receipts (US-6.6): one payment as a receipt — on screen (/admin/fees/payments/[id]) and as
// a PDF (/api/pdf/receipt/[paymentId], A4 two copies, A5 or 80 mm thermal) — and the list of receipts.
// A receipt never changes after it is made: it shows what this payment paid on which
// invoice. The PDF's statement (`withDue`) is worked out as things stood when the receipt was made.
import "server-only";
import type { Prisma } from "@prisma/client";
import { dhakaDayEnd, dhakaDayStart, toDhakaYmd, ymdOf } from "@/lib/dates";
import { toEnglishDigits } from "@/lib/bangla";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { fileDataUri } from "@/server/storage/data-uri";
import { statementItems } from "@/server/services/receipt-statement";
import { isUpcoming } from "./upcoming";
export type { StatementItem } from "@/server/services/receipt-statement";

const personName = (u: { email: string | null; phone: string | null; staff: { nameBn: string | null; nameEn: string } | null }) => ({
  nameBn: u.staff?.nameBn || u.staff?.nameEn || u.email || u.phone || "",
  nameEn: u.staff?.nameEn || u.email || u.phone || "",
});
const USER = { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;
const COLLECTOR = { select: { ...USER.select, roles: { select: { role: true } } } } as const;
// the role printed next to who prepared the receipt: the first of these the user has
const ROLE_ORDER = ["ACCOUNTANT", "OFFICE_STAFF", "ADMIN", "CLASS_TEACHER", "TEACHER", "GUARDIAN", "STUDENT"] as const;
const mainRole = (roles: { role: string }[]) => ROLE_ORDER.find((r) => roles.some((x) => x.role === r)) ?? null;

/** Everything a receipt shows, or null when it isn't this school's. `withLogo`, `withDue` for PDFs. */
export async function receiptData(sdb: SchoolDb, paymentId: number, { withLogo = false, withDue = false } = {}) {
  const p = await sdb.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, receiptNo: true, amount: true, method: true, trxId: true, paidAt: true, createdAt: true,
      status: true, voidReason: true, voidedAt: true,
      collectedBy: COLLECTOR,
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
    statement: withDue ? await statementOf(sdb, e.id, p) : null, // PDF only
    school: {
      nameBn: school.nameBn, nameEn: school.nameEn, eiin: school.eiin, phone: school.phone, email: school.email,
      address: [school.addressLine, school.upazila, school.district].filter(Boolean).join(", "),
      logo: withLogo ? await fileDataUri(school.logoUrl) : null,
    },
    payment: {
      id: p.id, receiptNo: p.receiptNo, amount: amountText(p.amount), method: p.method, trxId: p.trxId, paidAt: p.paidAt, createdAt: p.createdAt,
      status: p.status, voidReason: p.voidReason, voidedAt: p.voidedAt,
      collectedBy: { ...personName(p.collectedBy), role: mainRole(p.collectedBy.roles) }, voidedBy: p.voidedBy ? personName(p.voidedBy) : null,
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

/**
 * All the student's fees step by step, as they stood when the receipt was made: each invoice still
 * owed before this payment (lines and invoices added later are left out), their total, what
 * earlier receipts paid on them, what this one paid, and what was left to pay in all after it.
 * Monthly fees come together per fee and kind of line over months in a row:
 * "মাসিক বেতন: জানু - অক্টো ২০২৬ (১০ × ৳৮০০)".
 */
async function statementOf(sdb: SchoolDb, enrollmentId: number, p: { id: number; amount: Prisma.Decimal; createdAt: Date; paidAt: Date; allocations: { invoice: { id: number } }[] }) {
  const paidHere = new Set(p.allocations.map((a) => a.invoice.id));
  const month = toDhakaYmd(p.paidAt).slice(0, 7);
  const invoices = await sdb.invoice.findMany({
    where: { enrollmentId, createdAt: { lte: p.createdAt }, OR: [{ status: { not: "CANCELLED" } }, { id: { in: [...paidHere] } }] },
    orderBy: [{ periodYear: "asc" }, { periodMonth: "asc" }, { dueDate: "asc" }, { id: "asc" }],
    select: {
      id: true, periodYear: true, periodMonth: true, feeTypeId: true,
      feeType: { select: { nameBn: true, nameEn: true } },
      lines: { where: { createdAt: { lte: p.createdAt } }, orderBy: { id: "asc" }, select: { type: true, description: true, amount: true } },
      allocations: { where: { payment: { id: { lt: p.id }, status: "VALID" } }, select: { amount: true } },
    },
  });
  const rows = invoices.map((i) => {
    // an invoice never counts below zero (a discount bigger than the fee)
    const total = Math.max(0, i.lines.reduce((x, l) => x + toPaisa(amountText(l.amount)), 0));
    const before = i.allocations.reduce((x, a) => x + toPaisa(amountText(a.amount)), 0);
    return { ...i, total, before };
  })
    // paid off earlier: not part of it; a month still to come (billed in advance) only when this receipt paid it
    .filter((i) => paidHere.has(i.id) || (i.total - i.before > 0 && !isUpcoming(i, month)));
  const total = rows.reduce((t, i) => t + i.total, 0);
  const paidBefore = rows.reduce((t, i) => t + i.before, 0);
  const paidNow = toPaisa(amountText(p.amount));
  return {
    items: statementItems(rows),
    total: fromPaisa(total), paidBefore: fromPaisa(paidBefore), paidNow: fromPaisa(paidNow), remaining: fromPaisa(Math.max(0, total - paidBefore - paidNow)),
  };
}

export type ReceiptStatement = NonNullable<Awaited<ReturnType<typeof statementOf>>>;

export const RECEIPT_LIST_LIMIT = 200;

/**
 * Receipts of one day (Dhaka time), newest first, or — with a search — any day: a receipt
 * number (R-2026-00012, or just 12) or a Student ID. The total counts valid receipts only.
 */
export async function listReceipts(sdb: SchoolDb, { day, q }: { day: string; q: string }) {
  const term = toEnglishDigits(q).trim().toUpperCase();
  let where: Prisma.PaymentWhereInput;
  const code = /^(\d{4})-(\d{1,6})$/.exec(term);
  const scanned = /^9((?:19|20)\d{2})(\d{5,6})$/.exec(term); // a receipt's barcode: 9 + year + number
  if (scanned) {
    where = { receiptNo: `R-${scanned[1]}-${scanned[2]}` };
  } else if (/^\d{1,6}$/.test(term)) {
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
