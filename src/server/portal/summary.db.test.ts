// npm run test:db — the portal home's numbers (T5.14): today's mark, the month's rate, dues only
// when fees may be seen, and only results whose time has come.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { ALL_FEATURES } from "@/server/services/plan-features";
import { myChildren, type Portal } from "./children";
import { portalFeesAllowed, portalOwnsPayment } from "./fees";
import { visibleResultOwner } from "./results";
import { portalSummary } from "./summary";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // Thursday
const NOW = new Date("2026-11-12T06:00:00Z");

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `PS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `ps-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `ps-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `ps-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"], studentCanSeeFees: false } });
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.six = six;
  const sec = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.gUser = (await db.user.create({ data: { schoolId: S, phone: "01711000001", roles: { create: [{ role: "GUARDIAN" }] } } })).id;
  id.sUser = (await db.user.create({ data: { schoolId: S, username: `ps-${run}`, roles: { create: [{ role: "STUDENT" }] } } })).id;
  const g = (await db.guardian.create({ data: { schoolId: S, name: "G", phone: "01711000001", userId: id.gUser } })).id;
  const s = await db.student.create({ data: { schoolId: S, studentCode: `ps-${run}`, nameBn: "রহিম", nameEn: "Rahim", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), userId: id.sUser } });
  await db.studentGuardian.create({ data: { studentId: s.id, guardianId: g, relation: "FATHER", isPrimary: true } });
  id.e = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: six, sectionId: sec, roll: 1 } })).id;
  const mark = (date: string, status: "PRESENT" | "ABSENT") => db.attendance.create({ data: { schoolId: S, enrollmentId: id.e, date: dateOnly(date), status, takenById: actor } });
  await mark("2026-11-10", "PRESENT");
  await mark("2026-11-11", "ABSENT");
  await mark(TODAY, "PRESENT");
  await mark("2026-11-09", "PRESENT");
  const fee = (await db.feeType.findFirstOrThrow({ where: { schoolId: S } })).id;
  await db.invoice.create({ data: { schoolId: S, enrollmentId: id.e, sessionId: id.session, feeTypeId: fee, title: "নভেম্বর", dueDate: new Date("2026-11-10"), totalAmount: "800", lines: { create: [{ type: "FEE", description: "fee", amount: "800" }] } } });
  const batch = (publishedAt: Date, gpa: string) =>
    db.resultBatch.create({ data: { schoolId: S, sessionId: id.session, classId: six, kind: "FINAL", status: "PUBLISHED", publishedAt, results: { create: [{ schoolId: S, enrollmentId: id.e, totalMarks: "500", gpa, letterGrade: "A", isPassed: true, meritPosition: 3, details: { graded: true, uncapped: null, fullMarks: 600, sectionPosition: 1, subjects: [] } }] } } });
  await batch(new Date("2026-11-01T04:00:00Z"), "4.25"); // out
  await batch(new Date("2026-11-20T04:00:00Z"), "5.00"); // scheduled: not yet
  const res = await db.result.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { id: true } });
  id.out = res[0].id;
  id.later = res[1].id;
  id.student = s.id;
  id.pay = (await db.payment.create({ data: { schoolId: S, receiptNo: "R-1", enrollmentId: id.e, amount: "300", method: "CASH", paidAt: NOW, collectedById: actor } })).id;
  id.otherStudent = (await db.student.create({ data: { schoolId: S, studentCode: `ps-${run}-x`, nameBn: "অন্য", nameEn: "Other", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } })).id;
  const oe = (await db.enrollment.create({ data: { schoolId: S, studentId: id.otherStudent, sessionId: id.session, classId: six, sectionId: sec, roll: 2 } })).id;
  id.otherPay = (await db.payment.create({ data: { schoolId: S, receiptNo: "R-2", enrollmentId: oe, amount: "300", method: "CASH", paidAt: NOW, collectedById: actor } })).id;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.result.deleteMany({ where });
  await db.payment.deleteMany({ where });
  await db.resultBatch.deleteMany({ where });
  await db.invoice.deleteMany({ where });
  await db.attendance.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

const portal = async (userId: number, role: "GUARDIAN" | "STUDENT") => {
  const children = await myChildren(sdb(), { id: userId, roles: [role] });
  return { user: { id: userId, roles: [role] }, sdb: sdb(), children, child: children[0], features: ALL_FEATURES } as unknown as Portal;
};

describe("portal home", () => {
  it("a guardian: today's mark, the month's rate, dues, the result that is out (not the scheduled one)", async () => {
    const s = await portalSummary(await portal(id.gUser, "GUARDIAN"), TODAY, NOW);
    expect(s.today).toBe("PRESENT");
    expect(s.month).toMatchObject({ present: 3, absent: 1, rate: 75 });
    expect(s.dues).toEqual({ due: "800.00", months: 1, late: "0.00" });
    expect(s.latest).toMatchObject({ kind: "FINAL", gpa: 4.25, merit: 3 });
  });

  it("a student: no dues unless the school allows it; a day off says so", async () => {
    expect((await portalSummary(await portal(id.sUser, "STUDENT"), TODAY, NOW)).dues).toBeNull();
    await db.schoolSetting.update({ where: { schoolId: S }, data: { studentCanSeeFees: true } });
    expect((await portalSummary(await portal(id.sUser, "STUDENT"), TODAY, NOW)).dues).toMatchObject({ due: "800.00" });
    const fri = await portalSummary(await portal(id.sUser, "STUDENT"), "2026-11-13", NOW);
    expect([fri.today, fri.todayOff]).toEqual([null, { kind: "weekly", day: "FRI" }]);
  });
});

describe("a result in the portal", () => {
  it("only one's own child's, only once its time has come", async () => {
    expect(await visibleResultOwner(sdb(), [id.student], id.out, NOW)).toBe(id.student);
    expect(await visibleResultOwner(sdb(), [id.student], id.later, NOW)).toBeNull(); // scheduled
    expect(await visibleResultOwner(sdb(), [id.student], id.later, new Date("2026-11-20T05:00:00Z"))).toBe(id.student);
    expect(await visibleResultOwner(sdb(), [id.student + 1], id.out, NOW)).toBeNull(); // someone else's child
    expect(await visibleResultOwner(sdb(), [id.student], -1, NOW)).toBeNull();
  });
});

describe("fees in the portal", () => {
  it("guardians always; students only when the school allows; only one's own child's receipts", async () => {
    const g = { id: id.gUser, roles: ["GUARDIAN" as const] };
    const st = { id: id.sUser, roles: ["STUDENT" as const] };
    expect(await portalFeesAllowed(sdb(), g.roles)).toBe(true);
    expect(await portalOwnsPayment(sdb(), g, id.pay)).toBe(true);
    expect(await portalOwnsPayment(sdb(), g, id.otherPay)).toBe(false);
    await db.schoolSetting.update({ where: { schoolId: S }, data: { studentCanSeeFees: false } });
    expect(await portalFeesAllowed(sdb(), st.roles)).toBe(false);
    expect(await portalOwnsPayment(sdb(), st, id.pay)).toBe(false);
    await db.schoolSetting.update({ where: { schoolId: S }, data: { studentCanSeeFees: true } });
    expect(await portalOwnsPayment(sdb(), st, id.pay)).toBe(true);
    expect(await portalFeesAllowed(sdb(), ["TEACHER"])).toBe(false);
  });
});
