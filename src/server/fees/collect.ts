// The fee collection page (/admin/fees/collect, US-6.6): finding the student and showing
// everything they owe. Taking the money itself is collectPayment in ./payments.ts.
import "server-only";
import type { Prisma } from "@prisma/client";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { amountText } from "@/lib/money";
import { interpretSearch, searchWhere } from "@/server/students/list-query";
import { openInvoices } from "./payments";
import { billedBy, currentMonth } from "./upcoming";
import { advanceMonths } from "./invoices";

const OPEN = { in: ["UNPAID", "PARTIAL"] as ("UNPAID" | "PARTIAL")[] };
export const SEARCH_LIMIT = 20;

/** Open invoices per enrollment: what is still owed and on how many invoices (months to come: not owed). */
async function duesOf(sdb: SchoolDb, enrollmentIds: number[], month = currentMonth()) {
  if (enrollmentIds.length === 0) return new Map<number, { due: string; count: number }>();
  const rows = await sdb.invoice.groupBy({
    by: ["enrollmentId"],
    where: { enrollmentId: { in: enrollmentIds }, status: OPEN, AND: [billedBy(month)] },
    _sum: { totalAmount: true, paidAmount: true },
    _count: { _all: true },
  });
  return new Map(
    rows.map((r) => [
      r.enrollmentId,
      { due: fromPaisa(Math.max(0, toPaisa(amountText(r._sum.totalAmount ?? 0)) - toPaisa(amountText(r._sum.paidAmount ?? 0)))), count: r._count._all },
    ]),
  );
}

/**
 * Students matching the search box (Student ID, guardian phone, roll / number, or a name —
 * the same rules as the student list). One row per enrollment: this year's, plus any earlier
 * year that still has something unpaid. A student who left (TC) is found too: old dues can
 * still be paid.
 */
export async function searchToCollect(sdb: SchoolDb, raw: string) {
  const search = searchWhere(interpretSearch(raw));
  if (!search) return { rows: [], more: false };
  const where: Prisma.EnrollmentWhereInput = {
    AND: [search, { OR: [{ session: { isCurrent: true } }, { invoices: { some: { status: OPEN } } }] }],
  };
  const found = await sdb.enrollment.findMany({
    where,
    orderBy: [{ session: { startDate: "desc" } }, { class: { order: "asc" } }, { section: { name: "asc" } }, { roll: "asc" }],
    take: SEARCH_LIMIT + 1,
    select: {
      id: true,
      roll: true,
      status: true,
      session: { select: { name: true, isCurrent: true } },
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, status: true } },
    },
  });
  const rows = found.slice(0, SEARCH_LIMIT);
  const dues = await duesOf(sdb, rows.map((r) => r.id));
  return {
    rows: rows.map((r) => ({ ...r, due: dues.get(r.id)?.due ?? "0.00", openCount: dues.get(r.id)?.count ?? 0 })),
    more: found.length > SEARCH_LIMIT,
  };
}
export type CollectSearchRow = Awaited<ReturnType<typeof searchToCollect>>["rows"][number];

/**
 * Everything the cashier needs for one enrollment, or null when it isn't this school's.
 * `advance`: the months to come that can be billed and paid now (this year's session only).
 */
export async function collectPanel(sdb: SchoolDb, enrollmentId: number, month = currentMonth()) {
  const e = await sdb.enrollment.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true,
      roll: true,
      status: true,
      session: { select: { name: true, isCurrent: true } },
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      group: { select: { nameBn: true, nameEn: true } },
      student: {
        select: {
          id: true, studentCode: true, nameBn: true, nameEn: true, status: true,
          guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { relation: true, guardian: { select: { name: true, phone: true } } } },
        },
      },
    },
  });
  if (!e) return null;
  const [invoices, others, payments, advance] = await Promise.all([
    openInvoices(sdb, e.id, month),
    // The same student's other years with something unpaid: paid on their own receipt.
    sdb.enrollment.findMany({
      where: { studentId: e.student.id, id: { not: e.id }, invoices: { some: { status: OPEN } } },
      orderBy: { session: { startDate: "desc" } },
      select: { id: true, session: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true } } },
    }),
    sdb.payment.findMany({
      where: { enrollmentId: e.id },
      orderBy: [{ paidAt: "desc" }, { id: "desc" }],
      take: 5,
      select: { id: true, receiptNo: true, amount: true, method: true, paidAt: true, status: true },
    }),
    e.session.isCurrent ? advanceMonths(sdb, e.id, month) : Promise.resolve([]),
  ]);
  const otherDues = await duesOf(sdb, others.map((o) => o.id));
  const due = fromPaisa(invoices.filter((i) => !i.upcoming).reduce((s, i) => s + toPaisa(i.due), 0));
  return {
    enrollment: e,
    guardian: e.student.guardians[0] ?? null,
    invoices,
    due,
    others: others.map((o) => ({ ...o, due: otherDues.get(o.id)?.due ?? "0.00" })),
    payments: payments.map((p) => ({ ...p, amount: amountText(p.amount) })),
    advance,
  };
}
export type CollectPanel = NonNullable<Awaited<ReturnType<typeof collectPanel>>>;
