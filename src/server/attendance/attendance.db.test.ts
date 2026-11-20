// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { attendanceSheet, mayTake, mySections, saveAttendance, type Taker } from "./attendance";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // Thursday
const who: Record<string, Taker> = {};
const names = async (u: Taker) => (await mySections(sdb(), u, TODAY)).map((s) => `${s.class.nameEn} ${s.name}`);
const save = (u: Taker, sectionId: number, marks: Record<number, string>, date = TODAY) => saveAttendance(sdb(), S, u, { sectionId, date, marks }, TODAY);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `AT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `at-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "হাজিরা", nameEn: "AT School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`at-${run}`);
  other = await make(`at2-${run}`);
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.now = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.old = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"] } });
  await db.holiday.create({ data: { schoolId: S, date: dateOnly("2026-11-11"), title: "Test Day" } });
  const cls = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } })).id;
  id.six = await cls(9);
  id.seven = await cls(10);
  const section = (classId: number, name: string) => db.section.create({ data: { schoolId: S, classId, name } }).then((s) => s.id);
  id.sixA = await section(id.six, "A");
  id.sixB = await section(id.six, "B");
  id.sevenA = await section(id.seven, "A");
  id.math = (await db.subject.create({ data: { schoolId: S, nameBn: "গণিত", nameEn: "Math", code: "109" } })).id;

  // People: admin, a class teacher (of Six A), a subject teacher (math in Seven A, and Six B last year).
  const user = async (phone: string, roles: ("ADMIN" | "TEACHER" | "CLASS_TEACHER")[], staffName?: string) => {
    const u = await db.user.create({ data: { schoolId: S, phone, roles: { create: roles.map((role) => ({ role })) } } });
    const staff = staffName ? await db.staff.create({ data: { schoolId: S, nameEn: staffName, designation: "Teacher", phone, userId: u.id } }) : null;
    return { taker: { id: u.id, roles }, staffId: staff?.id ?? 0 };
  };
  const admin = await user("01711000001", ["ADMIN"]);
  const ct = await user("01711000002", ["TEACHER", "CLASS_TEACHER"], "Rahima");
  const st = await user("01711000003", ["TEACHER"], "Karim");
  const idle = await user("01711000004", ["TEACHER"], "Idle");
  Object.assign(who, { admin: admin.taker, ct: ct.taker, st: st.taker, idle: idle.taker });
  await db.classTeacherAssignment.create({ data: { sessionId: id.now, sectionId: id.sixA, staffId: ct.staffId } });
  await db.teacherSubjectAssignment.create({ data: { sessionId: id.now, sectionId: id.sevenA, subjectId: id.math, staffId: st.staffId } });
  await db.teacherSubjectAssignment.create({ data: { sessionId: id.old, sectionId: id.sixB, subjectId: id.math, staffId: st.staffId } }); // last year: doesn't count

  let n = 0;
  const student = async (sectionId: number, classId: number, roll: number, opts: { sessionId?: number; left?: boolean } = {}) => {
    n++;
    const s = await db.student.create({
      data: { schoolId: S, studentCode: `2026-${String(n).padStart(4, "0")}`, nameBn: `S${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status: opts.left ? "LEFT" : "ACTIVE" },
    });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: opts.sessionId ?? id.now, classId, sectionId, roll, status: opts.left ? "LEFT" : "ACTIVE" } })).id;
  };
  id.e2 = await student(id.sixA, id.six, 2);
  id.e1 = await student(id.sixA, id.six, 1);
  id.e3 = await student(id.sixA, id.six, 3);
  id.eLeft = await student(id.sixA, id.six, 4, { left: true });
  id.eOld = await student(id.sixA, id.six, 9, { sessionId: id.old });
  id.eB = await student(id.sixB, id.six, 1);
  id.otherSection = (await db.section.create({ data: { schoolId: other, classId: (await db.schoolClass.findFirstOrThrow({ where: { schoolId: other, order: 9 } })).id, name: "A" } })).id;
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

describe("student attendance", () => {
  it("who sees which sections: admin all, class teacher own, subject teacher where they teach now", async () => {
    expect(await names(who.admin)).toEqual(["Class Six A", "Class Six B", "Class Seven A"]);
    expect(await names(who.ct)).toEqual(["Class Six A"]);
    expect(await names(who.st)).toEqual(["Class Seven A"]); // not Six B: that was last year
    expect(await names(who.idle)).toEqual([]);
    expect(await mayTake(sdb(), who.ct, id.sixB, TODAY)).toBeNull();
    expect(await mayTake(sdb(), who.admin, id.otherSection, TODAY)).toBeNull();
    const sixA = (await mySections(sdb(), who.admin, TODAY)).find((s) => s.id === id.sixA)!;
    expect([sixA.students, sixA.takenToday, sixA.session.name]).toEqual([3, false, "2026"]);
  });

  it("the sheet: this session's active students in roll order, everyone unmarked at first", async () => {
    const sec = (await mayTake(sdb(), who.ct, id.sixA, TODAY))!;
    const sheet = await attendanceSheet(sdb(), sec, TODAY);
    expect(sheet.students.map((s) => `${s.roll}:${s.status ?? "-"}`)).toEqual(["1:-", "2:-", "3:-"]);
    expect([sheet.off, sheet.taken, sheet.lastSaved]).toEqual([null, false, null]);
  });

  it("saves today, edits it the same day, records who took it", async () => {
    expect(await save(who.ct, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "ABSENT", [id.e3]: "PRESENT" })).toEqual({ ok: true, changed: 3, absent: 1, nowAbsent: [id.e2], noLongerAbsent: [] });
    expect(await save(who.ct, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "ABSENT", [id.e3]: "PRESENT" })).toEqual({ ok: true, changed: 0, absent: 1, nowAbsent: [], noLongerAbsent: [] });
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "LATE", [id.e3]: "PRESENT" })).toEqual({ ok: true, changed: 1, absent: 0, nowAbsent: [], noLongerAbsent: [id.e2] });
    const rows = await db.attendance.findMany({ where: { schoolId: S }, orderBy: { enrollmentId: "asc" }, select: { enrollmentId: true, status: true, takenById: true } });
    expect(rows.map((r) => [r.enrollmentId === id.e2 ? "e2" : "x", r.status, r.takenById === who.admin.id ? "admin" : "ct"]).sort()).toEqual([["e2", "LATE", "admin"], ["x", "PRESENT", "ct"], ["x", "PRESENT", "ct"]]);
    const sec = (await mayTake(sdb(), who.ct, id.sixA, TODAY))!;
    const sheet = await attendanceSheet(sdb(), sec, TODAY);
    expect([sheet.taken, sheet.tally.late, sheet.lastSaved?.by.nameEn]).toEqual([true, 1, "01711000001"]); // admin without a staff row: their phone
    expect((await mySections(sdb(), who.ct, TODAY))[0].takenToday).toBe(true);
  });

  it("refuses: not my section, a student from elsewhere, past, future, days off, bad status", async () => {
    expect(await save(who.st, id.sixA, { [id.e1]: "ABSENT" })).toEqual({ ok: false, error: "section" });
    expect(await save(who.ct, id.sixA, { [id.eB]: "ABSENT" })).toEqual({ ok: false, error: "student" }); // Six B's student
    expect(await save(who.ct, id.sixA, { [id.eLeft]: "ABSENT" })).toEqual({ ok: false, error: "student" }); // left
    expect(await save(who.ct, id.sixA, { [id.eOld]: "ABSENT" })).toEqual({ ok: false, error: "student" }); // last year
    expect(await save(who.ct, id.sixA, { [id.e1]: "ABSENT" }, "2026-11-10")).toEqual({ ok: false, error: "past" });
    expect(await save(who.ct, id.sixA, { [id.e1]: "ABSENT" }, "2026-11-13")).toEqual({ ok: false, error: "future" });
    expect(await save(who.ct, id.sixA, { [id.e1]: "GONE" })).toEqual({ ok: false, error: "status" });
    // A holiday and a Friday, as "today".
    for (const day of ["2026-11-11", "2026-11-13"]) {
      expect(await saveAttendance(sdb(), S, who.ct, { sectionId: id.sixA, date: day, marks: { [id.e1]: "PRESENT" } }, day)).toEqual({ ok: false, error: "offDay" });
    }
    expect(await db.attendance.count({ where: { schoolId: S, status: "ABSENT" } })).toBe(0);
  });

  it("earlier days: only the admin, only inside the session, and every change is logged", async () => {
    // A teacher can't, even for their own section.
    expect(await save(who.ct, id.sixA, { [id.e1]: "ABSENT" }, "2026-11-10")).toEqual({ ok: false, error: "past" });
    // The admin takes a missed day (Tue 10 Nov) and then corrects it.
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "ABSENT", [id.e3]: "PRESENT" }, "2026-11-10")).toEqual({ ok: true, changed: 3, absent: 1, nowAbsent: [id.e2], noLongerAbsent: [] });
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "LEAVE", [id.e3]: "PRESENT" }, "2026-11-10")).toEqual({ ok: true, changed: 1, absent: 0, nowAbsent: [], noLongerAbsent: [id.e2] });
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT", [id.e2]: "LEAVE", [id.e3]: "PRESENT" }, "2026-11-10")).toEqual({ ok: true, changed: 0, absent: 0, nowAbsent: [], noLongerAbsent: [] });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "Attendance" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => [l.action, l.entityId, l.userId === who.admin.id])).toEqual([
      ["CREATE", "2026-11-10 · Class Six A", true],
      ["UPDATE", "2026-11-10 · Class Six A", true],
    ]);
    expect([logs[1].before, logs[1].after]).toEqual([{ "Roll 2 · S1 (2026-0001)": "ABSENT" }, { "Roll 2 · S1 (2026-0001)": "LEAVE" }]);
    // Today's saves (earlier tests) wrote no log: same-day edits by the taker are normal work.
    expect(logs.some((l) => l.entityId.startsWith(TODAY))).toBe(false);
    // Still no days off, nothing before the session, and the other day's rows are separate.
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT" }, "2026-11-11")).toEqual({ ok: false, error: "offDay" });
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT" }, "2026-11-06")).toEqual({ ok: false, error: "offDay" }); // Friday
    expect(await save(who.admin, id.sixA, { [id.e1]: "PRESENT" }, "2025-12-30")).toEqual({ ok: false, error: "beforeSession" });
    const sec = (await mayTake(sdb(), who.admin, id.sixA, TODAY))!;
    expect((await attendanceSheet(sdb(), sec, "2026-11-10")).students.map((x) => x.status)).toEqual(["PRESENT", "LEAVE", "PRESENT"]);
    expect((await attendanceSheet(sdb(), sec, TODAY)).students.map((x) => x.status)).toEqual(["PRESENT", "LATE", "PRESENT"]);
  });
});
