// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { applyLateFees } from "./late-fees-job";
import { collectPayment, openInvoices } from "./payments";
import { voidPayment, waiveLateFee } from "./corrections";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-03-20";
const state = async () =>
  (await db.invoice.findMany({ where: { schoolId: S, enrollmentId: id.e1 }, orderBy: { periodMonth: "asc" } })).map((i) => `${i.periodMonth}:${i.paidAmount.toFixed(2)}/${i.totalAmount.toFixed(2)}:${i.status}`);

async function invoice(enrollmentId: number, month: number, fee: string, late?: string) {
  const total = (Number(fee) + Number(late ?? 0)).toFixed(2);
  return (
    await db.invoice.create({
      data: {
        schoolId: S, enrollmentId, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: month, title: `মাসিক বেতন ${month}`,
        dueDate: new Date(`2026-${String(month).padStart(2, "0")}-10`), totalAmount: total,
        lines: { create: [{ type: "FEE", description: "fee", amount: fee }, ...(late ? [{ type: "LATE_FEE" as const, description: "late", amount: late }] : [])] },
      },
    })
  ).id;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `FIX ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `fix-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "পেমেন্ট", nameEn: "Pay School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`fix-${run}`);
  other = await make(`fix2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const sec = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.tuition = (await db.feeType.findFirstOrThrow({ where: { schoolId: S, nameEn: "Monthly Tuition" } })).id;
  const student = async (code: string) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: `S${code}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: six, sectionId: sec, roll: Number(code.slice(-1)) } })).id;
  };
  id.e1 = await student("2026-0001");
  id.e2 = await student("2026-0002");
  id.jan = await invoice(id.e1, 1, "500.00", "50.00");
  id.feb = await invoice(id.e1, 2, "500.00", "20.00");
  id.mar = await invoice(id.e1, 3, "500.00");
  id.e2jan = await invoice(id.e2, 1, "500.00");
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.invoiceLine.deleteMany({ where: { invoice: where } });
    await db.invoice.deleteMany({ where });
    await db.lateFeeRule.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.user.deleteMany({ where });
    await db.academicSession.deleteMany({ where });
    await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
    await db.gradeScale.deleteMany({ where });
    await db.smsTemplate.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

const take = (invoiceIds: number[], amount: string) =>
  collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds, amount, method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY);
const due = async () => (await openInvoices(sdb(), id.e1)).map((i) => `${i.title}:${i.lateDue}+${i.feeDue}`);

describe("voiding a receipt", () => {
  it("needs a reason; gives the money back to the invoices; the number stays used; can't be voided twice", async () => {
    const r = await take([id.jan, id.feb], "600");
    if (!r.ok) throw new Error(r.error);
    expect(await state()).toEqual(["1:550.00/550.00:PAID", "2:50.00/520.00:PARTIAL", "3:0.00/500.00:UNPAID"]);
    expect(await voidPayment(sdb(), S, r.paymentId, "  ab ", id.admin)).toEqual({ ok: false, error: "reason" });
    expect(await voidPayment(forSchool(other), other, r.paymentId, "wrong student", id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await voidPayment(sdb(), S, r.paymentId, "ভুল শিক্ষার্থীর নামে নেওয়া", id.admin)).toEqual({ ok: true, receiptNo: "R-2026-00001" });
    expect(await state()).toEqual(["1:0.00/550.00:UNPAID", "2:0.00/520.00:UNPAID", "3:0.00/500.00:UNPAID"]);
    const p = await db.payment.findUniqueOrThrow({ where: { id: r.paymentId } });
    expect([p.status, p.voidReason, p.voidedById === id.admin, !!p.voidedAt]).toEqual(["VOID", "ভুল শিক্ষার্থীর নামে নেওয়া", true, true]);
    expect(await voidPayment(sdb(), S, r.paymentId, "again please", id.admin)).toEqual({ ok: false, error: "alreadyVoid" });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "VOID" } });
    expect([log.entityId, (log.after as { invoices: string }).invoices]).toEqual(["R-2026-00001", "মাসিক বেতন 1: −550.00; মাসিক বেতন 2: −50.00"]);
    // The next receipt gets the next number: a void one is never reused.
    const r2 = await take([id.jan], "550");
    expect(r2.ok && r2.receiptNo).toBe("R-2026-00002");
  });

  it("only the void's own share comes off when another receipt paid the same invoice", async () => {
    const r3 = await take([id.feb], "100");
    const r4 = await take([id.feb], "120");
    if (!r3.ok || !r4.ok) throw new Error("setup");
    expect(await voidPayment(sdb(), S, r3.paymentId, "typed twice", id.admin)).toMatchObject({ ok: true });
    expect((await state())[1]).toBe("2:120.00/520.00:PARTIAL");
  });
});

describe("waiving a late fee", () => {
  it("up to the late fee, never more than is still owed; with a reason", async () => {
    // jan: fully paid → nothing to waive (no refunds); mar: no late fee at all
    expect(await waiveLateFee(sdb(), S, id.jan, "", "poor family", id.admin)).toEqual({ ok: false, error: "nothingToWaive" });
    expect(await waiveLateFee(sdb(), S, id.mar, "", "poor family", id.admin)).toEqual({ ok: false, error: "nothingToWaive" });
    // e2's January: add a late fee of 60 by hand, then waive part of it
    await db.invoiceLine.create({ data: { invoiceId: id.e2jan, type: "LATE_FEE", description: "late", amount: "60" } });
    await db.invoice.update({ where: { id: id.e2jan }, data: { totalAmount: "560" } });
    expect(await waiveLateFee(sdb(), S, id.e2jan, "61", "poor family", id.admin)).toEqual({ ok: false, error: "tooMuch", max: "60.00" });
    expect(await waiveLateFee(sdb(), S, id.e2jan, "0", "poor family", id.admin)).toEqual({ ok: false, error: "amount", max: "60.00" });
    expect(await waiveLateFee(sdb(), S, id.e2jan, "40", "", id.admin)).toEqual({ ok: false, error: "reason", max: "60.00" });
    expect(await waiveLateFee(forSchool(other), other, id.e2jan, "40", "poor family", id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await waiveLateFee(sdb(), S, id.e2jan, "৪০", "দরিদ্র পরিবার", id.admin)).toEqual({ ok: true, waived: "40.00", invoiceTitle: "মাসিক বেতন 1" });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: id.e2jan }, include: { lines: { orderBy: { id: "asc" } } } });
    expect([inv.totalAmount.toFixed(2), inv.lines.map((l) => `${l.type}:${l.amount.toFixed(2)}`)]).toEqual(["520.00", ["FEE:500.00", "LATE_FEE:60.00", "LATE_FEE_WAIVER:-40.00"]]);
    // The rest (20) in one go with an empty amount
    expect(await waiveLateFee(sdb(), S, id.e2jan, "", "rest too", id.admin)).toMatchObject({ ok: true, waived: "20.00" });
    expect((await db.invoice.findUniqueOrThrow({ where: { id: id.e2jan } })).totalAmount.toFixed(2)).toBe("500.00");
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "WAIVE" }, orderBy: { id: "asc" } });
    expect([(log.before as { total: string }).total, (log.after as { waived: string; reason: string }).waived, (log.after as { reason: string }).reason]).toEqual(["560.00", "40.00", "দরিদ্র পরিবার"]);
  });

  it("a waiver that clears what is owed makes the invoice PAID; the daily job then leaves it alone", async () => {
    // March: 500 fee; pay 500, then a late fee of 30 appears; waive it → PAID again
    const r = await take([id.mar], "500");
    if (!r.ok) throw new Error(r.error);
    await db.invoiceLine.create({ data: { invoiceId: id.mar, type: "LATE_FEE", description: "late", amount: "30" } });
    await db.invoice.update({ where: { id: id.mar }, data: { totalAmount: "530", status: "PARTIAL" } });
    expect(await waiveLateFee(sdb(), S, id.mar, "", "school's mistake", id.admin)).toMatchObject({ ok: true, waived: "30.00" });
    expect((await state())[2]).toBe("3:500.00/500.00:PAID");
    // A late-fee rule exists, the job runs: e2's waived January is not charged again.
    await db.lateFeeRule.create({ data: { schoolId: S, feeTypeId: id.tuition, dueDay: 10, type: "PER_MONTH", amount: "50", maxAmount: null } });
    await applyLateFees(sdb(), S, "2026-03-20");
    const jan2 = await db.invoice.findUniqueOrThrow({ where: { id: id.e2jan }, include: { lines: true } });
    expect([jan2.totalAmount.toFixed(2), jan2.lines.filter((l) => l.type === "LATE_FEE").map((l) => l.amount.toFixed(2))]).toEqual(["500.00", ["60.00"]]);
    expect(await due()).toEqual(expect.arrayContaining([expect.stringMatching(/^মাসিক বেতন 2:/)]));
  });
});
