// Writing planned invoices with their lines (US-6.4; T17.3 the transport fee uses it too). Each one
// alone: a clash (the same month made meanwhile) is skipped, not fatal. Always `sdb`.
import "server-only";
import { Prisma } from "@prisma/client";
import { dateOnly } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { type PlannedInvoice, toPaisa } from "@/server/services/fees";

export async function writeInvoices(sdb: SchoolDb, schoolId: number, sessionId: number, feeTypeId: number, invoices: readonly PlannedInvoice[]) {
  let made = 0;
  for (const i of invoices) {
    try {
      await sdb.invoice.create({
        data: {
          schoolId, sessionId, enrollmentId: i.enrollmentId, feeTypeId, periodYear: i.periodYear, periodMonth: i.periodMonth, examId: i.examId,
          title: i.title, dueDate: dateOnly(i.dueDate), totalAmount: new Prisma.Decimal(i.total),
          // Nothing to pay (full free): already settled.
          status: toPaisa(i.total) === 0 ? "PAID" : "UNPAID",
          lines: { create: i.lines.map((l) => ({ type: l.type, description: l.description, amount: new Prisma.Decimal(l.amount) })) },
        },
      });
      made++;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // the same month was made meanwhile
      throw e;
    }
  }
  return made;
}
