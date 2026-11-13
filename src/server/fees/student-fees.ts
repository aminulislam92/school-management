// One student's fees, across all their years (US-3.7 / US-6.6): the profile's "Fees" tab,
// and the dues warning before a TC. Always called with `sdb`.
import "server-only";
import { ymdOf } from "@/lib/dates";
import { amountText } from "@/lib/money";
import type { SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { invoiceDue } from "@/server/services/payments";
import { billedBy, currentMonth, isUpcoming } from "./upcoming";

const OPEN = { in: ["UNPAID", "PARTIAL"] as ("UNPAID" | "PARTIAL")[] };
const plainLines = (lines: { type: string; amount: { toFixed(n: number): string } }[]) => lines.map((l) => ({ type: l.type, amount: amountText(l.amount) }));

/** What the student still owes, on every year's open invoices, oldest first (months to come: not yet). */
export async function studentDues(sdb: SchoolDb, studentId: number, month = currentMonth()) {
  const invoices = await sdb.invoice.findMany({
    where: { status: OPEN, enrollment: { studentId }, AND: [billedBy(month)] },
    orderBy: [{ dueDate: "asc" }, { id: "asc" }],
    select: { title: true, paidAmount: true, lines: { select: { type: true, amount: true } }, enrollment: { select: { id: true, session: { select: { isCurrent: true, startDate: true } } } } },
  });
  let fee = 0;
  let late = 0;
  const months: { title: string; due: string }[] = [];
  for (const i of invoices) {
    const d = invoiceDue(plainLines(i.lines), amountText(i.paidAmount));
    if (toPaisa(d.due) === 0) continue;
    fee += toPaisa(d.feeDue);
    late += toPaisa(d.lateDue);
    months.push({ title: i.title, due: d.due });
  }
  // Where "take payment" should open: the oldest year that still owes something.
  const enrollmentId = invoices.find((i) => toPaisa(invoiceDue(plainLines(i.lines), amountText(i.paidAmount)).due) > 0)?.enrollment.id ?? null;
  return { due: fromPaisa(fee + late), fee: fromPaisa(fee), late: fromPaisa(late), months, enrollmentId };
}
export type StudentDues = Awaited<ReturnType<typeof studentDues>>;

/**
 * Every invoice (with its lines split up) and every receipt, year by year, newest year first.
 * `upcoming`: a month to come (billed in advance) — its due isn't counted in `due`.
 */
export async function studentFees(sdb: SchoolDb, studentId: number, month = currentMonth()) {
  const enrollments = await sdb.enrollment.findMany({
    where: { studentId },
    orderBy: { session: { startDate: "desc" } },
    select: {
      id: true, roll: true,
      session: { select: { name: true, isCurrent: true } },
      class: { select: { nameBn: true, nameEn: true } },
      section: { select: { name: true } },
      invoices: {
        orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        select: { id: true, title: true, dueDate: true, totalAmount: true, paidAmount: true, status: true, periodYear: true, periodMonth: true, lines: { select: { type: true, amount: true } } },
      },
      payments: { orderBy: [{ paidAt: "desc" }, { id: "desc" }], select: { id: true, receiptNo: true, amount: true, method: true, paidAt: true, status: true } },
    },
  });
  let due = 0;
  let paid = 0;
  const years = enrollments.map((e) => {
    const invoices = e.invoices.map((i) => {
      const sum = (types: string[]) => fromPaisa(i.lines.filter((l) => types.includes(l.type)).reduce((s, l) => s + toPaisa(amountText(l.amount)), 0));
      const d = i.status === "CANCELLED" ? "0.00" : invoiceDue(plainLines(i.lines), amountText(i.paidAmount)).due;
      const upcoming = isUpcoming(i, month);
      if (!upcoming) due += toPaisa(d);
      return {
        id: i.id, title: i.title, dueDate: ymdOf(i.dueDate), status: i.status,
        fee: sum(["FEE"]), discount: sum(["DISCOUNT"]), late: sum(["LATE_FEE", "LATE_FEE_WAIVER"]), waived: sum(["LATE_FEE_WAIVER"]),
        total: amountText(i.totalAmount), paid: amountText(i.paidAmount), due: d, upcoming,
      };
    });
    const payments = e.payments.map((p) => ({ ...p, amount: amountText(p.amount) }));
    for (const p of payments) if (p.status === "VALID") paid += toPaisa(p.amount);
    return { enrollmentId: e.id, session: e.session.name, isCurrent: e.session.isCurrent, class: e.class, section: e.section.name, roll: e.roll, invoices, payments };
  });
  return { years: years.filter((y) => y.invoices.length || y.payments.length), due: fromPaisa(due), paid: fromPaisa(paid) };
}
export type StudentFees = Awaited<ReturnType<typeof studentFees>>;
