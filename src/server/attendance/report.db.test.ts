// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { monthReport, reportSections } from "./report";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // Thursday
type Who = { id: number; roles: ("ADMIN" | "TEACHER" | "CLASS_TEACHER")[] };
const who: Record<string, Who> = {};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `AR ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ar-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "রিপোর্ট", nameEn: "AR School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`ar-${run}`);
  other = await make(`ar2-${run}`);
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  // The session starts mid-month, on 3 Nov, to test "outside the session".
  id.now = (await db.academicSession.create({ data: { schoolId: S, name: "2026-27", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-11-03"), endDate: new Date("2027-10-31") } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"] } });
  await db.holiday.create({ data: { schoolId: S, date: dateOnly("2026-11-04"), title: "Test Day" } });
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.sixB = (await db.section.create({ data: { schoolId: S, classId: six, name: "B" } })).id;

  const user = async (phone: string, roles: Who["roles"], staff: boolean) => {
    const u = await db.user.create({ data: { schoolId: S, phone, roles: { create: roles.map((role) => ({ role })) } } });
    const st = staff ? await db.staff.create({ data: { schoolId: S, nameEn: phone, designation: "Teacher", phone, userId: u.id } }) : null;
    return { who: { id: u.id, roles }, staffId: st?.id ?? 0 };
  };
  const admin = await user("01711000001", ["ADMIN"], false);
  const ct = await user("01711000002", ["TEACHER", "CLASS_TEACHER"], true);
  const st = await user("01711000003", ["TEACHER"], true);
  Object.assign(who, { admin: admin.who, ct: ct.who, st: st.who });
  await db.classTeacherAssignment.create({ data: { sessionId: id.now, sectionId: id.sixB, staffId: ct.staffId } });
  // A plain teacher teaching in Six A: may take attendance there, but not see the report.
  const math = await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } });
  await db.teacherSubjectAssignment.create({ data: { sessionId: id.now, sectionId: id.sixA, subjectId: math.id, staffId: st.staffId } });

  let n = 0;
  const student = async (roll: number, left = false) => {
    n++;
    const s = await db.student.create({
      data: { schoolId: S, studentCode: `2026-${String(n).padStart(4, "0")}`, nameBn: `S${roll}`, nameEn: `S${roll}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status: left ? "LEFT" : "ACTIVE" },
    });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.now, classId: six, sectionId: id.sixB, roll, status: left ? "LEFT" : "ACTIVE" } })).id;
  };
  id.r1 = await student(1);
  id.r2 = await student(2);
  id.gone = await student(3, true); // left, but has a day in November
  id.goneEarly = await student(4, true); // left, no days in November
  const mark = (enrollmentId: number, day: string, status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE") =>
    db.attendance.create({ data: { schoolId: S, enrollmentId, date: dateOnly(day), status, takenById: ct.who.id } });
  await mark(id.r1, "2026-11-03", "PRESENT");
  await mark(id.r2, "2026-11-03", "ABSENT");
  await mark(id.gone, "2026-11-03", "PRESENT");
  await mark(id.r1, "2026-11-05", "LATE");
  await mark(id.r2, "2026-11-05", "PRESENT");
  await mark(id.r1, "2026-11-10", "PRESENT");
  await mark(id.r2, "2026-11-10", "LEAVE");
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.attendance.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.enrollment.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.subject.deleteMany({ where });
    await db.holiday.deleteMany({ where });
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

describe("monthly attendance report", () => {
  it("who sees which report: admin all, class teacher own section, a plain teacher none", async () => {
    const names = async (w: Who) => (await reportSections(sdb(), w)).map((s) => s.name);
    expect(await names(who.admin)).toEqual(["A", "B"]);
    expect(await names(who.ct)).toEqual(["B"]);
    expect(await names(who.st)).toEqual([]);
    expect(await reportSections(forSchool(other), who.admin)).toEqual([]); // the other school has no sections
  });

  it("the grid: rows in roll order (with a leaver who has days), days off and days outside the session", async () => {
    const sec = (await reportSections(sdb(), who.ct))[0];
    const r = await monthReport(sdb(), sec, "2026-11", TODAY);
    expect(r.rows.map((x) => `${x.roll}${x.left ? " left" : ""}`)).toEqual(["1", "2", "3 left"]); // roll 4 left with no November days
    const day = (d: string) => r.days.find((x) => x.date === d)!;
    expect([day("2026-11-02").outside, day("2026-11-03").outside]).toEqual([true, false]);
    expect([day("2026-11-04").off, day("2026-11-06").off]).toEqual([{ kind: "holiday", title: "Test Day" }, { kind: "weekly", day: "FRI" }]);
    expect([day("2026-11-12").future, day("2026-11-13").future]).toEqual([false, true]);
    expect([day("2026-11-03").present, day("2026-11-03").marked, day("2026-11-05").present]).toEqual([2, 3, 2]);
  });

  it("totals per student and for the class; missed school days", async () => {
    const sec = (await reportSections(sdb(), who.admin)).find((s) => s.name === "B")!;
    const r = await monthReport(sdb(), sec, "2026-11", TODAY);
    const row = (roll: number) => r.rows.find((x) => x.roll === roll)!.tally;
    expect(row(1)).toEqual({ present: 2, late: 1, absent: 0, leave: 0, marked: 3, rate: 100 });
    expect(row(2)).toEqual({ present: 1, late: 0, absent: 1, leave: 1, marked: 3, rate: 50 });
    expect(r.rows[0].statuses.slice(2, 5)).toEqual(["PRESENT", null, "LATE"]); // 3, 4 (holiday), 5 Nov
    expect(r.taughtDays).toBe(3);
    expect(r.overall).toEqual({ present: 4, late: 1, absent: 1, leave: 1, marked: 7, rate: 83 });
    // From the first day taken (3rd) to today (12th): not the 4th (holiday) or 6th (Fri); 3, 5, 10 were taken.
    expect(r.missed.map((d) => d.slice(8))).toEqual(["07", "08", "09", "11", "12"]);
    // Section A never took attendance: nothing counts as missed.
    const a = (await reportSections(sdb(), who.admin)).find((x) => x.name === "A")!;
    expect((await monthReport(sdb(), a, "2026-11", TODAY)).missed).toEqual([]);
    // October is before the session: every day is outside, nothing missed.
    const oct = await monthReport(sdb(), sec, "2026-10", TODAY);
    expect([oct.days.every((d) => d.outside), oct.missed, oct.rows.length]).toEqual([true, [], 2]);
  });
});
