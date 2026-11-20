// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toDhakaYmd } from "@/lib/dates";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { voidPayment, waiveLateFee } from "./corrections";
import { collectPayment } from "./payments";
import { collectionReport, duesReport, lateFeeReport } from "./reports";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = toDhakaYmd(new Date()); // receipts taken "today" keep the real moment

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
  planId = (await db.plan.create({ data: { name: `REP ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rep-${run}@x.test` } })).id;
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
  S = await make(`rep-${run}`);
  other = await make(`rep2-${run}`);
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

const take = (enrollmentId: number, invoiceIds: number[], amount: string, paidOn = TODAY, method = "CASH", trxId = "") =>
  collectPayment(sdb(), S, { enrollmentId, invoiceIds, amount, method, trxId, paidOn }, id.admin, TODAY);

describe("fee reports", () => {
  beforeAll(async () => {
    const a = await take(id.e1, [id.jan, id.feb, id.mar], "600"); // late 50 + 20 first, then 530 fee
    const b = await take(id.e2, [id.e2jan], "200", "2026-03-19", "BKASH", "TX9");
    const c = await take(id.e1, [id.mar], "100");
    if (!a.ok || !b.ok || !c.ok) throw new Error("setup");
    await voidPayment(sdb(), S, c.paymentId, "typed twice", id.admin);
    await db.invoiceLine.create({ data: { invoiceId: id.mar, type: "LATE_FEE", description: "late", amount: "60" } });
    await db.invoice.update({ where: { id: id.mar }, data: { totalAmount: "560" } });
    await waiveLateFee(sdb(), S, id.mar, "40", "দরিদ্র পরিবার", id.admin);
  });

  it("collection: valid receipts only, the late-fee part, by method / collector / day", async () => {
    const r = await collectionReport(sdb(), { from: "2026-03-19", to: TODAY });
    expect([r.count, r.total, r.late, r.fee, r.voidCount, r.voidTotal]).toEqual([2, "800.00", "70.00", "730.00", 1, "100.00"]);
    expect(r.byMethod).toEqual([{ method: "CASH", count: 1, total: "600.00" }, { method: "BKASH", count: 1, total: "200.00" }]);
    expect(r.byCollector).toEqual([{ name: { nameBn: "Admin", nameEn: "Admin" }, count: 2, total: "800.00", cash: "600.00", other: "200.00" }]);
    expect(r.byDay).toEqual([{ day: "2026-03-19", count: 1, total: "200.00" }, { day: TODAY, count: 1, total: "600.00" }]);
    const one = await collectionReport(sdb(), { from: "2026-03-19", to: "2026-03-19" });
    expect([one.count, one.total]).toEqual([1, "200.00"]);
    expect((await collectionReport(forSchool(other), { from: "2026-01-01", to: TODAY })).count).toBe(0);
  });

  it("dues: per student, fee and late fee apart, months oldest first, totals by class", async () => {
    const d = await duesReport(sdb(), { sessionIds: [id.session] });
    expect(d.rows.map((r) => [r.studentCode, r.months, r.fee, r.late, r.due])).toEqual([
      ["2026-0001", ["মাসিক বেতন 2", "মাসিক বেতন 3"], "970.00", "20.00", "990.00"],
      ["2026-0002", ["মাসিক বেতন 1"], "300.00", "0.00", "300.00"],
    ]);
    expect([d.byClass.map((c) => [c.students, c.total]), d.total]).toEqual([[[2, "1290.00"]], "1290.00"]);
    expect((await duesReport(sdb(), { sessionIds: [id.session], classId: 999999 })).rows).toEqual([]);
    expect((await duesReport(forSchool(other), { sessionIds: [id.session] })).rows).toEqual([]);
  });

  it("late fees: collected (from receipts), waived (with reason and who), still owed", async () => {
    const l = await lateFeeReport(sdb(), { from: "2026-01-01", to: TODAY });
    expect([l.collected, l.waived, l.owedNow]).toEqual(["70.00", "40.00", "20.00"]);
    expect(l.waivers.map((w) => [w.invoice, w.amount, w.reason, w.by?.nameEn, w.student.studentCode])).toEqual([["মাসিক বেতন 3", "40.00", "দরিদ্র পরিবার", "Admin", "2026-0001"]]);
  });
});
