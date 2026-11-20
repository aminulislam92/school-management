// npm run test:db — the class routine (T5.17): saving a section's week, times checked, a teacher
// in two sections at once refused, only this class's subjects and this school's teachers, the
// portal's reading of it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { routineEditor, saveRoutine, sectionRoutine } from "./routine";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const T = [{ periodNo: 1, start: "08:00", end: "08:45" }, { periodNo: 2, start: "08:45", end: "09:30" }];

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rt-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`rt-${run}`);
  other = await make(`rt2-${run}`);
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"] } });
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.A = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  id.B = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "B" } })).id;
  id.math = (await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } })).id;
  id.bangla = (await db.subject.create({ data: { schoolId: S, nameBn: "বাংলা", nameEn: "Bangla", code: "101" } })).id;
  id.notHere = (await db.subject.create({ data: { schoolId: S, nameBn: "পদার্থ", nameEn: "Physics", code: "136" } })).id;
  await db.classSubject.createMany({ data: [{ classId: id.six, subjectId: id.math }, { classId: id.six, subjectId: id.bangla }] });
  id.karim = (await db.staff.create({ data: { schoolId: S, nameEn: "Karim", nameBn: "করিম", designation: "Teacher", phone: "01711000001" } })).id;
  id.rahima = (await db.staff.create({ data: { schoolId: S, nameEn: "Rahima", designation: "Teacher", phone: "01711000002" } })).id;
  id.otherStaff = (await db.staff.create({ data: { schoolId: other, nameEn: "Elsewhere", designation: "Teacher", phone: "01711000003" } })).id;
  await db.teacherSubjectAssignment.create({ data: { sessionId: id.session, sectionId: id.A, subjectId: id.math, staffId: id.karim } });
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.routinePeriod.deleteMany({ where });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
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

const cell = (day: "SUN" | "MON" | "FRI", periodNo: number, subjectId: number | null, staffId: number | null, room: string | null = null) => ({ day, periodNo, subjectId, staffId, room });

describe("class routine", () => {
  it("the editor: school days without the weekly day off, this class's subjects, the subject teacher", async () => {
    const ed = (await routineEditor(sdb(), id.A))!;
    expect(ed.days).toEqual(["SAT", "SUN", "MON", "TUE", "WED", "THU"]);
    expect(ed.subjects.map((s) => s.id).sort()).toEqual([id.math, id.bangla].sort());
    expect(ed.teacherOf).toEqual({ [id.math]: id.karim });
    expect(await routineEditor(forSchool(other), id.A)).toBeNull();
  });

  it("saves the week; a Friday cell (day off) is dropped; saving the same again changes nothing", async () => {
    const week = { times: T, cells: [cell("SUN", 1, id.math, id.karim, "101"), cell("SUN", 2, id.bangla, id.rahima), cell("FRI", 1, id.math, id.karim)] };
    expect(await saveRoutine(sdb(), S, id.A, week, actor)).toEqual({ ok: true, changed: true });
    expect(await db.routinePeriod.count({ where: { sectionId: id.A } })).toBe(2);
    expect(await saveRoutine(sdb(), S, id.A, week, actor)).toEqual({ ok: true, changed: false });
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Routine" } })).toBe(1);
  });

  it("refuses: bad times, another class's subject, another school's teacher", async () => {
    expect(await saveRoutine(sdb(), S, id.B, { times: [{ periodNo: 1, start: "09:00", end: "08:00" }], cells: [cell("SUN", 1, id.math, null)] }, actor)).toEqual({ ok: false, times: { 1: "order" } });
    expect(await saveRoutine(sdb(), S, id.B, { times: [], cells: [cell("SUN", 1, id.math, null)] }, actor)).toEqual({ ok: false, times: { 1: "time" } });
    expect(await saveRoutine(sdb(), S, id.B, { times: T, cells: [cell("SUN", 1, id.notHere, null)] }, actor)).toEqual({ ok: false, error: "subject" });
    expect(await saveRoutine(sdb(), S, id.B, { times: T, cells: [cell("SUN", 1, id.math, id.otherStaff)] }, actor)).toEqual({ ok: false, error: "staff" });
  });

  it("a teacher in two sections at the same time: refused, nothing saved; another time is fine", async () => {
    const clash = await saveRoutine(sdb(), S, id.B, { times: [{ periodNo: 1, start: "08:30", end: "09:15" }], cells: [cell("SUN", 1, id.math, id.karim), cell("MON", 1, id.math, id.karim)] }, actor);
    expect(clash).toEqual({ ok: false, clashes: [{ day: "SUN", periodNo: 1, staffId: id.karim, where: { bn: "ষষ্ঠ শ্রেণি A", en: "Class Six A" } }] });
    expect(await db.routinePeriod.count({ where: { sectionId: id.B } })).toBe(0);
    expect(await saveRoutine(sdb(), S, id.B, { times: [{ periodNo: 1, start: "09:30", end: "10:15" }], cells: [cell("SUN", 1, id.math, id.karim)] }, actor)).toEqual({ ok: true, changed: true });
  });

  it("the portal reads it by day, with names", async () => {
    const r = await sectionRoutine(sdb(), id.A, id.session);
    expect(r.byDay.SUN.map((x) => [x.periodNo, x.startTime, x.subject?.nameEn, x.staff?.nameEn, x.room])).toEqual([[1, "08:00", "Math", "Karim", "101"], [2, "08:45", "Bangla", "Rahima", null]]);
    expect(r.byDay.MON).toEqual([]);
  });
});
