// npm run test:db — the school panel's home numbers (T5.18).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { moneyOverview, pendingAttendance, schoolOverview } from "./dashboard";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // Thursday
const NOW = new Date("2026-11-12T06:00:00Z");

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `DB ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `db-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `db-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `db-${run}@x.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"], smsCreditBalance: 30 } });
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.A = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.B = (await db.section.create({ data: { schoolId: S, classId: six, name: "B" } })).id;
  let n = 0;
  const kid = async (sectionId: number) => {
    n++;
    const s = await db.student.create({ data: { schoolId: S, studentCode: `db-${run}-${n}`, nameBn: "ক", nameEn: `K${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: six, sectionId, roll: n } })).id;
  };
  const a1 = await kid(id.A);
  const a2 = await kid(id.A);
  const b1 = await kid(id.B);
  id.b1 = b1;
  await db.attendance.createMany({ data: [{ schoolId: S, enrollmentId: a1, date: dateOnly(TODAY), status: "PRESENT", takenById: actor }, { schoolId: S, enrollmentId: a2, date: dateOnly(TODAY), status: "ABSENT", takenById: actor }] });
  const fee = (await db.feeType.findFirstOrThrow({ where: { schoolId: S } })).id;
  await db.invoice.create({ data: { schoolId: S, enrollmentId: b1, sessionId: id.session, feeTypeId: fee, title: "নভেম্বর", dueDate: new Date("2026-11-10"), totalAmount: "800", lines: { create: [{ type: "FEE", description: "fee", amount: "800" }] } } });
  const pay = (amount: string, at: string) => db.payment.create({ data: { schoolId: S, receiptNo: `R-${at}-${amount}`, enrollmentId: a1, amount, method: "CASH", paidAt: new Date(at), collectedById: actor } });
  await pay("500", "2026-11-12T04:00:00Z");
  await pay("300", "2026-11-11T04:00:00Z");
  await pay("200", "2026-10-30T04:00:00Z"); // last month
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.payment.deleteMany({ where });
  await db.invoice.deleteMany({ where });
  await db.attendance.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("dashboard", () => {
  it("the school: students, today's attendance by section, credits, the trial's days left", async () => {
    const o = await schoolOverview(sdb(), TODAY, NOW);
    expect([o.students, o.staff, o.smsCredits]).toEqual([3, 1, 30]);
    expect(o.attendance).toMatchObject({ present: 1, absent: 1, rate: 50, sections: 2, sectionsTaken: 1, off: null });
    expect(o.subscription).toMatchObject({ status: "TRIAL", daysLeft: 19 }); // 30-day trial from 1 November
    expect((await schoolOverview(sdb(), "2026-11-13", NOW)).attendance.off).toEqual({ kind: "weekly", day: "FRI" });
  });

  it("money: today, this month, dues", async () => {
    const m = await moneyOverview(sdb(), TODAY);
    expect(m).toEqual({ today: { total: "500.00", count: 1 }, month: { total: "800.00", count: 2 }, dues: { total: "800.00", students: 1 }, yesterday: "300.00" });
  });

  it("attendance still to take: only sections with students, none on a day off", async () => {
    const admin = await db.user.findFirstOrThrow({ where: { schoolId: S }, include: { roles: true } });
    const p = await pendingAttendance(sdb(), { id: admin.id, roles: ["ADMIN"] }, TODAY);
    expect(p.sections.map((s) => s.id)).toEqual([id.B]);
    expect((await pendingAttendance(sdb(), { id: admin.id, roles: ["ADMIN"] }, "2026-11-13")).sections).toEqual([]);
  });
});
