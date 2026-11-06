// The daily late-fee job (US-6.5): for every active school and every active late-fee rule,
// bring the late-fee line of each overdue, unpaid invoice up to "what is owed by today"
// (rules in src/server/services/late-fee.ts). Safe to run more than once a day, and after
// missed days: it always sets the total owed, never "adds today's part".
import "server-only";
import { schoolFeaturesAt } from "@/server/school/plan-access";
import { Prisma } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { db } from "@/lib/db";
import { amountText } from "@/lib/money";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { fromPaisa, toPaisa } from "@/server/services/fees";
import { lateFeeDecision, lateFeeLabel, type LateFeeRule } from "@/server/services/late-fee";
import { invoiceDue } from "@/server/services/payments";

/**
 * What the late-fee rule needs to know about an invoice: what is still unpaid of the fee
 * (payments cover late fee first — the same rule as taking a payment, services/payments.ts),
 * the current late-fee line, and whether late fee was ever waived on it.
 */
export function invoiceParts(lines: { type: string; amount: { toFixed(n: number): string } }[], paid: string) {
  const plain = lines.map((l) => ({ type: l.type, amount: amountText(l.amount) }));
  const lateLine = plain.filter((l) => l.type === "LATE_FEE").reduce((s, l) => s + toPaisa(l.amount), 0);
  return {
    feeUnpaid: invoiceDue(plain, paid).feeDue,
    lateCharged: fromPaisa(lateLine),
    waived: plain.some((l) => l.type === "LATE_FEE_WAIVER"),
  };
}

// Late fees keep growing on a student who is still at the school — also on last year's invoices
// after a promotion (that enrollment is PROMOTED / DETAINED now). Not after a TC or graduation.
const STILL_HERE = { status: { in: ["ACTIVE", "PROMOTED", "DETAINED"] }, student: { status: "ACTIVE" } } satisfies Prisma.EnrollmentWhereInput;

/** One school. Returns how many invoices got a higher late fee, and by how much in all. */
export async function applyLateFees(sdb: SchoolDb, schoolId: number, today: string) {
  const rules = await sdb.lateFeeRule.findMany({ where: { isActive: true, feeType: { isActive: true } }, select: { feeTypeId: true, type: true, amount: true, maxAmount: true } });
  let changed = 0;
  let added = 0;
  for (const r of rules) {
    const rule: LateFeeRule = { type: r.type, amount: amountText(r.amount), maxAmount: r.maxAmount === null ? null : amountText(r.maxAmount) };
    const invoices = await sdb.invoice.findMany({
      where: { feeTypeId: r.feeTypeId, status: { in: ["UNPAID", "PARTIAL"] }, dueDate: { lt: dateOnly(today) }, enrollment: STILL_HERE },
      select: { id: true, dueDate: true, paidAmount: true, totalAmount: true, lines: { select: { id: true, type: true, amount: true } } },
    });
    for (const inv of invoices) {
      const parts = invoiceParts(inv.lines, amountText(inv.paidAmount));
      const due = ymdOf(inv.dueDate);
      const d = lateFeeDecision(rule, { dueDate: due, feeUnpaid: parts.feeUnpaid, charged: parts.lateCharged, waived: parts.waived }, today);
      if (d.action !== "set") continue;
      const line = inv.lines.find((l) => l.type === "LATE_FEE");
      const description = lateFeeLabel(rule, due, today);
      await sdb.$transaction(async (tx) => {
        if (line) await tx.invoiceLine.update({ where: { id: line.id }, data: { amount: new Prisma.Decimal(d.amount), description } });
        else await tx.invoiceLine.create({ data: { invoiceId: inv.id, type: "LATE_FEE", description, amount: new Prisma.Decimal(d.amount) } });
        await tx.invoice.update({ where: { id: inv.id }, data: { totalAmount: new Prisma.Decimal(fromPaisa(toPaisa(amountText(inv.totalAmount)) + toPaisa(d.change))) } });
      });
      changed++;
      added += toPaisa(d.change);
    }
  }
  if (changed > 0) {
    await audit(sdb, { schoolId, userId: null, action: "LATE_FEE", entity: "Invoice", entityId: today, after: { by: "daily job", invoices: changed, added: fromPaisa(added) } });
  }
  return { changed, added: fromPaisa(added) };
}

export async function runLateFees(today: string) {
  const schools = await db.school.findMany({ where: { status: "ACTIVE" }, select: { id: true, code: true } });
  const report: { school: string; changed: number; added: string }[] = [];
  for (const s of schools) {
    if (!(await schoolFeaturesAt(s.id, new Date())).has("fees")) continue; // fees not in the school's plan (T6.6)
    report.push({ school: s.code, ...(await applyLateFees(forSchool(s.id), s.id, today)) });
  }
  return report;
}
