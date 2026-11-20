// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { collectPanel, searchToCollect } from "./collect";
import { collectPayment } from "./payments";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-03-20";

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
  planId = (await db.plan.create({ data: { name: `COL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `col-${run}@x.test` } })).id;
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
  S = await make(`col-${run}`);
  other = await make(`col2-${run}`);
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
  const g = await db.guardian.create({ data: { schoolId: S, name: "Karim", phone: `017${String(Date.now()).slice(-8)}` } });
  id.phone = Number(g.phone);
  const s1 = (await db.enrollment.findUniqueOrThrow({ where: { id: id.e1 } })).studentId;
  await db.studentGuardian.create({ data: { studentId: s1, guardianId: g.id, relation: "FATHER", isPrimary: true } });
  // Last year (not current) with one unpaid invoice.
  id.old = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", isCurrent: false, startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  id.e1old = (await db.enrollment.create({ data: { schoolId: S, studentId: s1, sessionId: id.old, classId: six, sectionId: sec, roll: 7 } })).id;
  id.oldDec = (await db.invoice.create({ data: { schoolId: S, enrollmentId: id.e1old, sessionId: id.old, feeTypeId: id.tuition, periodYear: 2025, periodMonth: 12, title: "Dec 2025", dueDate: new Date("2025-12-10"), totalAmount: "300", lines: { create: [{ type: "FEE", description: "fee", amount: "300" }] } } })).id;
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
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.student.deleteMany({ where });
    await db.guardian.deleteMany({ where });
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

describe("the fee collection page", () => {
  it("search: Student ID opens one; a phone finds the guardian's child; this year first, last year only while something is unpaid", async () => {
    const byCode = await searchToCollect(sdb(), "2026-2");
    expect(byCode.rows.map((r) => [r.id, r.due, r.openCount])).toEqual([[id.e2, "500.00", 1]]);
    const byName = await searchToCollect(sdb(), "S2026");
    expect(byName.rows.map((r) => [r.id, r.session.name, r.due])).toEqual([
      [id.e1, "2026", "1570.00"],
      [id.e2, "2026", "500.00"],
      [id.e1old, "2025", "300.00"],
    ]);
    expect((await searchToCollect(sdb(), `0${id.phone}`)).rows.map((r) => r.id).sort()).toEqual([id.e1, id.e1old].sort());
    expect(await searchToCollect(sdb(), "  ")).toEqual({ rows: [], more: false });
    expect((await searchToCollect(forSchool(other), "2026-0001")).rows).toEqual([]);
  });

  it("the panel: dues oldest first, the guardian, last year's dues pointed out", async () => {
    const p = await collectPanel(sdb(), id.e1);
    expect([p?.due, p?.invoices.map((i) => i.id), p?.guardian?.guardian.name, p?.others.map((o) => [o.id, o.due])]).toEqual(["1570.00", [id.jan, id.feb, id.mar], "Karim", [[id.e1old, "300.00"]]]);
    expect(await collectPanel(forSchool(other), id.e1)).toBeNull();
  });

  it("after a part payment: less due, the receipt among the recent ones; once last year is paid it drops out of the search", async () => {
    const r = await collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.jan], amount: "100", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY);
    expect(r.ok).toBe(true);
    const p = await collectPanel(sdb(), id.e1);
    expect([p?.due, p?.payments.map((x) => [x.receiptNo, x.amount])]).toEqual(["1470.00", [["R-2026-00001", "100.00"]]]);
    expect((await searchToCollect(sdb(), "2026-1")).rows.find((x) => x.id === id.e1)?.due).toBe("1470.00");
    await collectPayment(sdb(), S, { enrollmentId: id.e1old, invoiceIds: [id.oldDec], amount: "300", method: "BKASH", trxId: "AB12", paidOn: TODAY }, id.admin, TODAY);
    expect((await searchToCollect(sdb(), "S2026")).rows.map((x) => x.id)).not.toContain(id.e1old);
    expect((await collectPanel(sdb(), id.e1))?.others).toEqual([]);
  });
});
