// npm run test:db — the class routine demo: every section without a routine gets its week (the
// school's days × 7 periods, morning from 08:00, day shift from 12:30), each subject one teacher
// saved as the subject teacher, a class teacher; no teacher in two places at once; a section with
// a routine is left alone; a second run adds nothing.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { overlaps } from "@/server/services/routine";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { demoPeriodTimes, fillRoutineDemo } from "./routine-demo";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let admin: number;
let planId: number;
const id: Record<string, number> = {};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rd-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `rd-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `rd-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI", "SAT"] } });
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.A = (await db.section.create({ data: { schoolId: S, classId: six, name: "A" } })).id;
  id.B = (await db.section.create({ data: { schoolId: S, classId: six, name: "B", shift: "DAY" } })).id;
  id.C = (await db.section.create({ data: { schoolId: S, classId: six, name: "C" } })).id;
  for (const [code, nameEn] of [["101", "Bangla"], ["107", "English"], ["109", "Math"], ["127", "Science"]] as const) {
    const sub = await db.subject.create({ data: { schoolId: S, nameBn: nameEn, nameEn, code } });
    await db.classSubject.create({ data: { classId: six, subjectId: sub.id } });
    id[nameEn] = sub.id;
  }
  for (const nameEn of ["Karim", "Rahima", "Salma"]) id[nameEn] = (await db.staff.create({ data: { schoolId: S, nameEn, designation: "Teacher", phone: `0171${Math.floor(Math.random() * 1e7)}`.slice(0, 11) } })).id;
  id.office = (await db.staff.create({ data: { schoolId: S, nameEn: "Office", designation: "Office assistant", category: "STAFF", phone: "01811999999" } })).id;
  // C already has a routine made by hand: left alone
  await db.routinePeriod.create({ data: { schoolId: S, sessionId: id.session, sectionId: id.C, day: "SUN", periodNo: 1, startTime: "08:00", endTime: "08:40", subjectId: id.Math, staffId: id.Karim } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.routinePeriod.deleteMany({ where });
  await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
  await db.classTeacherAssignment.deleteMany({ where: { section: where } });
  await db.classSubject.deleteMany({ where: { class: where } });
  await db.subject.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  for (const m of ["academicSession", "smsTemplate", "leaveType", "feeType", "group"] as const) await (db[m] as unknown as { deleteMany(a: object): Promise<unknown> }).deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
});

describe("class routine demo", () => {
  it("the day's periods: 7 × 40 minutes, a 20-minute break after the 4th", () => {
    expect(demoPeriodTimes("08:00").map((t) => `${t.start}-${t.end}`)).toEqual(["08:00-08:40", "08:40-09:20", "09:20-10:00", "10:00-10:40", "11:00-11:40", "11:40-12:20", "12:20-13:00"]);
    expect(demoPeriodTimes("12:30")[0]).toEqual({ periodNo: 1, start: "12:30", end: "13:10" });
  });

  it("each section without a routine gets its week; teachers and class teachers saved; no clash; again adds nothing", async () => {
    const r = await fillRoutineDemo(S, admin);
    expect(r.sections).toBe(2);
    expect(r.periods).toBe(2 * 5 * 7); // two sections, five school days, seven periods
    expect(await db.routinePeriod.count({ where: { sectionId: id.C } })).toBe(1);
    const rows = await db.routinePeriod.findMany({ where: { schoolId: S, staffId: { not: null } }, select: { day: true, startTime: true, endTime: true, staffId: true, sectionId: true } });
    for (const a of rows) for (const b of rows) {
      if (a !== b && a.staffId === b.staffId && a.day === b.day) expect(overlaps({ start: a.startTime, end: a.endTime }, { start: b.startTime, end: b.endTime })).toBe(false);
    }
    expect(rows.some((x) => x.staffId === id.office)).toBe(false); // teachers only, never the office staff
    expect(rows.some((x) => x.staffId === id.Rahima) && rows.some((x) => x.staffId === id.Salma)).toBe(true);
    expect(await db.teacherSubjectAssignment.count({ where: { sectionId: { in: [id.A, id.B] } } })).toBe(8);
    expect(await db.classTeacherAssignment.count({ where: { sectionId: { in: [id.A, id.B] } } })).toBe(2);
    expect((await db.routinePeriod.findFirstOrThrow({ where: { sectionId: id.B, periodNo: 1 } })).startTime).toBe("12:30");
    const again = await fillRoutineDemo(S, admin);
    expect([again.sections, again.periods, again.assigned]).toEqual([0, 0, 0]);
  });
});
