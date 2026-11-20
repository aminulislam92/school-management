// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { collectPayment, openInvoices, type CollectInput } from "./payments";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-03-20";
const pay = (over: Partial<CollectInput> = {}) =>
  collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.jan, id.feb, id.mar], amount: "600", method: "CASH", trxId: "", paidOn: TODAY, ...over }, id.admin, TODAY);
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
  planId = (await db.plan.create({ data: { name: `PAY ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `pay-${run}@x.test` } })).id;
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
  S = await make(`pay-${run}`);
  other = await make(`pay2-${run}`);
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
    await db.invoice.deleteMany({ where });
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

describe("taking a payment", () => {
  it("shows what is owed, oldest first", async () => {
    expect((await openInvoices(sdb(), id.e1)).map((i) => `${i.title}:${i.lateDue}+${i.feeDue}`)).toEqual(["মাসিক বেতন 1:50.00+500.00", "মাসিক বেতন 2:20.00+500.00", "মাসিক বেতন 3:0.00+500.00"]);
  });

  it("refuses bad input before touching anything", async () => {
    expect(await pay({ amount: "0" })).toEqual({ ok: false, error: "amount" });
    expect(await pay({ amount: "abc" })).toEqual({ ok: false, error: "amount" });
    expect(await pay({ method: "CHEQUE" })).toEqual({ ok: false, error: "method" });
    expect(await pay({ method: "BKASH", trxId: " " })).toEqual({ ok: false, error: "trxId" });
    expect(await pay({ paidOn: "2026-03-21" })).toEqual({ ok: false, error: "paidOn" }); // future
    expect(await pay({ invoiceIds: [] })).toEqual({ ok: false, error: "noInvoices" });
    expect(await pay({ invoiceIds: [id.jan, id.e2jan] })).toEqual({ ok: false, error: "changed" }); // someone else's invoice
    expect(await pay({ amount: "2000" })).toEqual({ ok: false, error: "tooMuch", due: "1570.00" });
    expect(await collectPayment(forSchool(other), other, { enrollmentId: id.e1, invoiceIds: [id.jan], amount: "10", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY)).toEqual({ ok: false, error: "student" });
    expect(await db.payment.count({ where: { schoolId: S } })).toBe(0);
  });

  it("a part payment: late fees first, then the oldest month; one receipt", async () => {
    const r = await pay({ amount: "৬০০" });
    expect(r).toEqual({
      ok: true, paymentId: expect.any(Number), receiptNo: "R-2026-00001", amount: "600.00",
      allocations: [{ invoiceId: id.jan, amount: "550.00" }, { invoiceId: id.feb, amount: "50.00" }],
    });
    expect(await state()).toEqual(["1:550.00/550.00:PAID", "2:50.00/520.00:PARTIAL", "3:0.00/500.00:UNPAID"]);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Payment" } });
    expect([log.entityId, (log.after as { invoices: string }).invoices]).toEqual(["R-2026-00001", "মাসিক বেতন 1: 550.00; মাসিক বেতন 2: 50.00"]);
  });

  it("the rest by bKash with a transaction ID; receipt numbers run on; a paid invoice can't be chosen again", async () => {
    const r = await pay({ invoiceIds: [id.feb, id.mar], amount: "970", method: "BKASH", trxId: "8N7A6B5C" });
    expect(r.ok && [r.receiptNo, r.allocations]).toEqual(["R-2026-00002", [{ invoiceId: id.feb, amount: "470.00" }, { invoiceId: id.mar, amount: "500.00" }]]);
    expect(await state()).toEqual(["1:550.00/550.00:PAID", "2:520.00/520.00:PAID", "3:500.00/500.00:PAID"]);
    const p = await db.payment.findFirstOrThrow({ where: { schoolId: S, receiptNo: "R-2026-00002" } });
    expect([p.method, p.trxId, p.amount.toFixed(2), p.collectedById === id.admin]).toEqual(["BKASH", "8N7A6B5C", "970.00", true]);
    expect(await pay({ invoiceIds: [id.jan], amount: "1" })).toEqual({ ok: false, error: "changed" });
    expect(await openInvoices(sdb(), id.e1)).toEqual([]);
  });

  it("two cashiers paying the same month at the same moment: one wins, the other is refused, no number is lost", async () => {
    const both = await Promise.all([
      collectPayment(sdb(), S, { enrollmentId: id.e2, invoiceIds: [id.e2jan], amount: "500", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY),
      collectPayment(sdb(), S, { enrollmentId: id.e2, invoiceIds: [id.e2jan], amount: "500", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY),
    ]);
    expect(both.filter((r) => r.ok).length).toBe(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, error: "changed" });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: id.e2jan } });
    expect([inv.paidAmount.toFixed(2), inv.status]).toEqual(["500.00", "PAID"]);
    expect((await db.payment.findMany({ where: { schoolId: S }, orderBy: { id: "asc" } })).map((p) => p.receiptNo)).toEqual(["R-2026-00001", "R-2026-00002", "R-2026-00003"]);
    // The next receipt after the refused one: still no gap.
    const extra = await db.invoice.create({ data: { schoolId: S, enrollmentId: id.e2, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: 2, title: "x", dueDate: new Date("2026-02-10"), totalAmount: "100", lines: { create: [{ type: "FEE", description: "fee", amount: "100" }] } } });
    const r = await collectPayment(sdb(), S, { enrollmentId: id.e2, invoiceIds: [extra.id], amount: "100", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY);
    expect(r.ok && r.receiptNo).toBe("R-2026-00004");
  });

  it("a receipt for an earlier day keeps that day; the year of the receipt picks its number series", async () => {
    const dec = await db.invoice.create({ data: { schoolId: S, enrollmentId: id.e2, sessionId: id.session, feeTypeId: id.tuition, periodYear: 2026, periodMonth: 3, title: "y", dueDate: new Date("2026-03-10"), totalAmount: "100", lines: { create: [{ type: "FEE", description: "fee", amount: "100" }] } } });
    const r = await collectPayment(sdb(), S, { enrollmentId: id.e2, invoiceIds: [dec.id], amount: "100", method: "CASH", trxId: "", paidOn: "2026-03-18" }, id.admin, TODAY);
    expect(r.ok && r.receiptNo).toBe("R-2026-00005");
    const p = await db.payment.findFirstOrThrow({ where: { receiptNo: "R-2026-00005", schoolId: S } });
    expect(p.paidAt.toISOString().slice(0, 10)).toBe("2026-03-18");
  });
});
