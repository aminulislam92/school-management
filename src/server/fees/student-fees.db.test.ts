// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { issueTc } from "@/server/students/leaving";
import { TcInput } from "@/server/students/leaving-schema";
import { collectPayment } from "./payments";
import { studentDues, studentFees } from "./student-fees";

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
  planId = (await db.plan.create({ data: { name: `SF ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sf-${run}@x.test` } })).id;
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
  S = await make(`sf-${run}`);
  other = await make(`sf2-${run}`);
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
    await db.certificate.deleteMany({ where }); // T13.3: a TC writes its certificate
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

const studentOf = async (enrollmentId: number) => (await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).studentId;

describe("one student's fees", () => {
  it("dues across the open invoices, oldest first; fee and late fee apart", async () => {
    const r = await collectPayment(sdb(), S, { enrollmentId: id.e1, invoiceIds: [id.jan, id.feb], amount: "600", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY);
    if (!r.ok) throw new Error(r.error);
    const s1 = await studentOf(id.e1);
    expect(await studentDues(sdb(), s1)).toEqual({ due: "970.00", fee: "970.00", late: "0.00", months: [{ title: "মাসিক বেতন 2", due: "470.00" }, { title: "মাসিক বেতন 3", due: "500.00" }], enrollmentId: id.e1 });
    expect((await studentDues(forSchool(other), s1)).due).toBe("0.00");
  });

  it("the fees tab: every invoice split into fee / discount / late fee, and every receipt", async () => {
    const f = await studentFees(sdb(), await studentOf(id.e1));
    expect([f.due, f.paid, f.years.length]).toEqual(["970.00", "600.00", 1]);
    expect(f.years[0].invoices.map((i) => [i.title, i.fee, i.late, i.paid, i.due, i.status])).toEqual([
      ["মাসিক বেতন 1", "500.00", "50.00", "550.00", "0.00", "PAID"],
      ["মাসিক বেতন 2", "500.00", "20.00", "50.00", "470.00", "PARTIAL"],
      ["মাসিক বেতন 3", "500.00", "0.00", "0.00", "500.00", "UNPAID"],
    ]);
    expect(f.years[0].payments.map((p) => [p.receiptNo, p.amount])).toEqual([["R-2026-00001", "600.00"]]);
  });

  it("a TC with dues needs the admin's OK, and the dues go into the TC's log", async () => {
    const s1 = await studentOf(id.e1);
    const input = TcInput.parse({ leftOn: TODAY, reason: "অন্য স্কুলে ভর্তি" });
    expect(await issueTc(sdb(), S, s1, input, id.admin, new Date(`${TODAY}T10:00:00+06:00`))).toEqual({ ok: false, errors: { dues: "dues" } });
    expect((await db.student.findUniqueOrThrow({ where: { id: s1 } })).status).toBe("ACTIVE");
    const r = await issueTc(sdb(), S, s1, { ...input, duesOk: true }, id.admin, new Date(`${TODAY}T10:00:00+06:00`));
    expect(r).toMatchObject({ ok: true });
    // T13.3: the certificate doesn't say "nothing owed"
    expect((await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.certificateId! : 0 } })).data).toMatchObject({ duesCleared: false });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC" } });
    expect([(log.after as { duesAtTc: string }).duesAtTc, (log.after as { duesMonths: string }).duesMonths]).toEqual(["970.00", "মাসিক বেতন 2, মাসিক বেতন 3"]);
    // No dues: no tick needed.
    const s2 = await studentOf(id.e2);
    await collectPayment(sdb(), S, { enrollmentId: id.e2, invoiceIds: [id.e2jan], amount: "500", method: "CASH", trxId: "", paidOn: TODAY }, id.admin, TODAY);
    expect(await issueTc(sdb(), S, s2, input, id.admin, new Date(`${TODAY}T10:00:00+06:00`))).toMatchObject({ ok: true });
  });
});
