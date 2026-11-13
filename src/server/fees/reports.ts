// Fee reports (ACCOUNTANT / ADMIN, US-6.8). One file for the page and the Excel export, so
// both always show the same numbers.
//   collectionReport — money taken in a date range (one day = the daily report): by method,
//                      by collector (cash to hand over), by day; void receipts kept apart
//   duesReport       — who still owes what, by class / section, oldest month first
//   lateFeeReport    — late fee collected and waived in a date range, and what is still owed
// Days are Dhaka days. Only VALID receipts count as money taken.
import "server-only";
import { billedBy, currentMonth } from "./upcoming";
import type { PaymentMethod, Prisma } from "@prisma/client";
import { dhakaDayEnd, dhakaDayStart, toDhakaYmd, ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { ONLINE_METHODS, PAYMENT_METHODS, invoiceDue } from "@/server/services/payments";

export type DayRange = { from: string; to: string };
const USER = { select: { email: true, phone: true, staff: { select: { nameBn: true, nameEn: true } } } } as const;
/** A staff member's name, or their email / phone when they have no staff record. */
export const personName = (u: { email: string | null; phone: string | null; staff: { nameBn: string | null; nameEn: string } | null }) => ({
  nameBn: u.staff?.nameBn || u.staff?.nameEn || u.email || u.phone || "",
  nameEn: u.staff?.nameEn || u.email || u.phone || "",
});
const inRange = ({ from, to }: DayRange) => ({ gte: dhakaDayStart(from), lte: dhakaDayEnd(to) });
const OPEN = { in: ["UNPAID", "PARTIAL"] as ("UNPAID" | "PARTIAL")[] };

// ── Money taken ────────────────────────────────────────────────────────

export async function collectionReport(sdb: SchoolDb, range: DayRange) {
  const payments = await sdb.payment.findMany({
    where: { paidAt: inRange(range) },
    orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    select: { amount: true, method: true, status: true, paidAt: true, collectedById: true, collectedBy: USER, allocations: { select: { lateAmount: true } } },
  });
  let total = 0;
  let late = 0;
  let count = 0;
  let voidCount = 0;
  let voidTotal = 0;
  // the office's ways, then the guardians' online ones (portal)
  const byMethod = new Map<PaymentMethod, { count: number; total: number }>([...PAYMENT_METHODS, ...ONLINE_METHODS].map((m) => [m, { count: 0, total: 0 }]));
  const byCollector = new Map<number, { name: { nameBn: string; nameEn: string }; count: number; total: number; cash: number }>();
  const byDay = new Map<string, { count: number; total: number }>();
  for (const p of payments) {
    const amount = toPaisa(amountText(p.amount));
    if (p.status === "VOID") {
      voidCount++;
      voidTotal += amount;
      continue;
    }
    count++;
    total += amount;
    late += p.allocations.reduce((s, a) => s + toPaisa(amountText(a.lateAmount)), 0);
    const m = byMethod.get(p.method)!;
    m.count++;
    m.total += amount;
    // a guardian paying online is not a cashier: no collector row for it
    if (!(ONLINE_METHODS as readonly string[]).includes(p.method)) {
      const c = byCollector.get(p.collectedById) ?? { name: personName(p.collectedBy), count: 0, total: 0, cash: 0 };
      c.count++;
      c.total += amount;
      if (p.method === "CASH") c.cash += amount;
      byCollector.set(p.collectedById, c);
    }
    const day = toDhakaYmd(p.paidAt);
    const d = byDay.get(day) ?? { count: 0, total: 0 };
    d.count++;
    d.total += amount;
    byDay.set(day, d);
  }
  return {
    count,
    total: fromPaisa(total),
    late: fromPaisa(late),
    fee: fromPaisa(total - late),
    voidCount,
    voidTotal: fromPaisa(voidTotal),
    byMethod: [...byMethod].filter(([, v]) => v.count > 0).map(([method, v]) => ({ method, count: v.count, total: fromPaisa(v.total) })),
    byCollector: [...byCollector.values()]
      .sort((a, b) => b.total - a.total)
      .map((c) => ({ name: c.name, count: c.count, total: fromPaisa(c.total), cash: fromPaisa(c.cash), other: fromPaisa(c.total - c.cash) })),
    byDay: [...byDay].map(([day, v]) => ({ day, count: v.count, total: fromPaisa(v.total) })),
  };
}
export type CollectionReport = Awaited<ReturnType<typeof collectionReport>>;

// ── Who still owes ─────────────────────────────────────────────────────

export type DuesFilter = { sessionIds: number[]; classId?: number; sectionId?: number };

export async function duesReport(sdb: SchoolDb, f: DuesFilter, month = currentMonth()) {
  const where: Prisma.InvoiceWhereInput = {
    status: OPEN,
    AND: [billedBy(month)], // months to come (billed in advance) aren't owed yet
    sessionId: { in: f.sessionIds },
    enrollment: { ...(f.classId ? { classId: f.classId } : {}), ...(f.sectionId ? { sectionId: f.sectionId } : {}) },
  };
  const invoices = await sdb.invoice.findMany({
    where,
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: {
      title: true, dueDate: true, paidAmount: true,
      lines: { select: { type: true, amount: true } },
      enrollment: {
        select: {
          id: true, roll: true,
          class: { select: { id: true, nameBn: true, nameEn: true, order: true } },
          section: { select: { name: true } },
          student: {
            select: {
              id: true, studentCode: true, nameBn: true, nameEn: true, status: true,
              guardians: { orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1, select: { guardian: { select: { phone: true } } } },
            },
          },
        },
      },
    },
  });

  type Row = {
    enrollmentId: number; studentId: number; studentCode: string; nameBn: string; nameEn: string; left: boolean; phone: string | null;
    class: { id: number; nameBn: string; nameEn: string; order: number }; section: string; roll: number;
    months: string[]; oldest: string; fee: number; late: number;
  };
  const rows = new Map<number, Row>();
  for (const inv of invoices) {
    const d = invoiceDue(inv.lines.map((l) => ({ type: l.type, amount: amountText(l.amount) })), amountText(inv.paidAmount));
    if (toPaisa(d.due) === 0) continue;
    const e = inv.enrollment;
    const r = rows.get(e.id) ?? {
      enrollmentId: e.id, studentId: e.student.id, studentCode: e.student.studentCode, nameBn: e.student.nameBn, nameEn: e.student.nameEn,
      left: e.student.status !== "ACTIVE", phone: e.student.guardians[0]?.guardian.phone ?? null,
      class: e.class, section: e.section.name, roll: e.roll, months: [], oldest: ymdOf(inv.dueDate), fee: 0, late: 0,
    };
    r.months.push(inv.title);
    r.fee += toPaisa(d.feeDue);
    r.late += toPaisa(d.lateDue);
    rows.set(e.id, r);
  }
  const list = [...rows.values()].sort((a, b) => a.class.order - b.class.order || a.section.localeCompare(b.section) || a.roll - b.roll);
  const byClass = new Map<number, { class: Row["class"]; students: number; total: number }>();
  for (const r of list) {
    const c = byClass.get(r.class.id) ?? { class: r.class, students: 0, total: 0 };
    c.students++;
    c.total += r.fee + r.late;
    byClass.set(r.class.id, c);
  }
  const sum = (k: "fee" | "late") => fromPaisa(list.reduce((s, r) => s + r[k], 0));
  return {
    rows: list.map(({ fee, late, ...r }) => ({ ...r, fee: fromPaisa(fee), late: fromPaisa(late), due: fromPaisa(fee + late) })),
    byClass: [...byClass.values()].map((c) => ({ ...c, total: fromPaisa(c.total) })),
    fee: sum("fee"),
    late: sum("late"),
    total: fromPaisa(list.reduce((s, r) => s + r.fee + r.late, 0)),
  };
}
export type DuesReport = Awaited<ReturnType<typeof duesReport>>;

// ── Late fees ──────────────────────────────────────────────────────────

export async function lateFeeReport(sdb: SchoolDb, range: DayRange) {
  const [allocations, waivers, open] = await Promise.all([
    sdb.paymentAllocation.findMany({ where: { payment: { status: "VALID", paidAt: inRange(range) }, lateAmount: { gt: 0 } }, select: { lateAmount: true } }),
    sdb.invoiceLine.findMany({
      where: { type: "LATE_FEE_WAIVER", createdAt: inRange(range) },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, amount: true, reason: true, description: true, createdAt: true, createdById: true,
        invoice: { select: { title: true, enrollment: { select: { roll: true, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } }, student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true } } } } } },
      },
    }),
    sdb.invoice.findMany({ where: { status: OPEN, lines: { some: { type: "LATE_FEE" } } }, select: { paidAmount: true, lines: { select: { type: true, amount: true } } } }),
  ]);
  const byIds = [...new Set(waivers.map((w) => w.createdById).filter((x): x is number => x !== null))];
  const users = byIds.length ? await sdb.user.findMany({ where: { id: { in: byIds } }, select: { id: true, ...USER.select } }) : [];
  const userName = new Map(users.map((u) => [u.id, personName(u)]));
  const collected = allocations.reduce((s, a) => s + toPaisa(amountText(a.lateAmount)), 0);
  const waived = waivers.reduce((s, w) => s - toPaisa(amountText(w.amount)), 0);
  const owed = open.reduce((s, i) => s + toPaisa(invoiceDue(i.lines.map((l) => ({ type: l.type, amount: amountText(l.amount) })), amountText(i.paidAmount)).lateDue), 0);
  return {
    collected: fromPaisa(collected),
    waived: fromPaisa(waived),
    owedNow: fromPaisa(owed),
    waivers: waivers.map((w) => ({
      id: w.id,
      at: w.createdAt,
      amount: fromPaisa(-toPaisa(amountText(w.amount))),
      reason: w.reason ?? w.description,
      by: w.createdById ? (userName.get(w.createdById) ?? null) : null,
      invoice: w.invoice.title,
      student: { ...w.invoice.enrollment.student, class: w.invoice.enrollment.class, section: w.invoice.enrollment.section.name, roll: w.invoice.enrollment.roll },
    })),
  };
}
export type LateFeeReport = Awaited<ReturnType<typeof lateFeeReport>>;
