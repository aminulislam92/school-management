// npm run test:db — student leave (T8.6)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { dateOnly } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { attendanceSheet, saveAttendance, type Taker } from "./attendance";
import { monthReport, reportSections } from "./report";
import { studentAttendance } from "./student";
import { applyStudentLeave, cancelStudentLeave, childLeaves, decideStudentLeave, deciderSections, pendingStudentLeave, revokeStudentLeave, studentLeaveList } from "./student-leave";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12"; // Thursday; Friday off, 2026-11-11 a holiday
const who: Record<string, Taker> = {};
const apply = (enrollmentId: number, from: string, to: string, opts: { approveNow?: boolean; sections?: Set<number> | null } = {}) =>
  applyStudentLeave(sdb(), S, actor, enrollmentId, { from, to, reason: "fever" }, { sections: opts.sections ?? null, approveNow: opts.approveNow, today: TODAY });
const studentOf = async (enrollmentId: number) => (await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { studentId: true } })).studentId;

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sl-${run}@x.test` } })).id;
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
  S = await make(`sl-${run}`);
  other = await make(`sl2-${run}`);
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
    await db.studentLeave.deleteMany({ where });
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

describe("student leave", () => {
  it("counts school days; refuses outside the session, a range with no school day, and overlaps", async () => {
    // Mon 9 – Fri 13: the 11th is a holiday, Friday off → 9, 10, 12 = 3
    expect(await apply(id.e2, "2026-11-09", "2026-11-13")).toMatchObject({ ok: true, days: 3, approved: false });
    expect(await apply(id.e2, "2026-11-13", "2026-11-16")).toEqual({ ok: false, error: "overlap", field: "from" });
    expect(await apply(id.e3, "2026-12-30", "2027-01-02")).toEqual({ ok: false, error: "session", field: "from" });
    expect(await apply(id.e3, "2026-11-13", "2026-11-13")).toEqual({ ok: false, error: "noSchoolDays", field: "to" });
    expect(await apply(id.eLeft, "2026-11-16", "2026-11-16")).toMatchObject({ ok: false, error: "student" });
    expect(await apply(id.eOld, "2026-11-16", "2026-11-16")).toMatchObject({ ok: false, error: "student" }); // last year's enrollment
  });

  it("the class teacher answers for their own section only; a subject teacher for none", async () => {
    expect(await deciderSections(sdb(), who.admin)).toBeNull();
    expect([...(await deciderSections(sdb(), who.ct))!]).toEqual([id.sixA]);
    expect((await deciderSections(sdb(), who.st))!.size).toBe(0);
    const b = await apply(id.eB, "2026-11-16", "2026-11-16");
    if (!b.ok) throw new Error("setup");
    expect(await decideStudentLeave(sdb(), S, who.ct, b.id, { approve: true, note: null }, TODAY)).toEqual({ ok: false, error: "notFound" });
    expect(await apply(id.eB, "2026-11-17", "2026-11-17", { sections: await deciderSections(sdb(), who.ct) })).toMatchObject({ ok: false, error: "student" });
    expect(await pendingStudentLeave(sdb(), await deciderSections(sdb(), who.ct))).toBe(1); // e2 only (Six A)
    expect(await pendingStudentLeave(sdb(), null)).toBe(2);
    expect((await studentLeaveList(sdb(), await deciderSections(sdb(), who.st), { status: "PENDING", sectionId: null, year: 2026 }))).toEqual([]);
  });

  it("approving turns saved days into LEAVE; unmarked days show from the request", async () => {
    // today's sheet was taken: e1 absent. The guardian's leave for today and tomorrow is approved after.
    expect(await saveAttendance(sdb(), S, who.ct, { sectionId: id.sixA, date: TODAY, marks: { [id.e1]: "ABSENT", [id.e2]: "PRESENT", [id.e3]: "PRESENT" } }, TODAY)).toMatchObject({ ok: true });
    const r = await apply(id.e1, "2026-11-12", "2026-11-13");
    if (!r.ok) throw new Error("setup");
    expect(await decideStudentLeave(sdb(), S, who.ct, r.id, { approve: true, note: "get well" }, TODAY)).toEqual({ ok: true, enrollmentId: id.e1, marked: ["2026-11-12"] });
    expect((await db.attendance.findFirstOrThrow({ where: { enrollmentId: id.e1, date: dateOnly(TODAY) } })).status).toBe("LEAVE");
    expect(await decideStudentLeave(sdb(), S, who.ct, r.id, { approve: false, note: null }, TODAY)).toEqual({ ok: false, error: "notPending" });

    // e2's 9–13 approved by the admin; nobody had marked the 9th and 10th
    const e2 = (await studentLeaveList(sdb(), null, { status: "PENDING", sectionId: id.sixA, year: 2026 }))[0];
    expect(e2.enrollmentId).toBe(id.e2);
    expect(await decideStudentLeave(sdb(), S, who.admin, e2.id, { approve: true, note: null }, TODAY)).toMatchObject({ ok: true, marked: ["2026-11-12"] }); // marked present today → LEAVE
    const sheet = await attendanceSheet(sdb(), { id: id.sixA, session: { id: id.now } }, "2026-11-10");
    expect(sheet.students.find((s) => s.enrollmentId === id.e2)).toMatchObject({ status: null, onLeave: true });
    expect(sheet.students.find((s) => s.enrollmentId === id.e3)).toMatchObject({ onLeave: false });
    const section = (await reportSections(sdb(), who.admin)).find((s) => s.id === id.sixA)!;
    const m = await monthReport(sdb(), section, "2026-11", TODAY);
    const row = m.rows.find((x) => x.enrollmentId === id.e2)!;
    expect([9, 10, 11, 12, 13].map((d) => row.statuses[d - 1])).toEqual(["LEAVE", "LEAVE", null, "LEAVE", null]); // 11 holiday, 13 future
    expect(m.days[8].marked).toBe(0); // nobody took the 9th: still "not taken"
    const cal = await studentAttendance(sdb(), await studentOf(id.e2), "2026-11", TODAY);
    expect(cal!.calendar.find((d) => d.date === "2026-11-09")).toMatchObject({ status: "LEAVE", missed: false });
  });

  it("the guardian cancels their own child's request before it starts; the class teacher revokes", async () => {
    const later = await apply(id.e3, "2026-11-16", "2026-11-17");
    if (!later.ok) throw new Error("setup");
    expect(await cancelStudentLeave(sdb(), S, later.id, await studentOf(id.e1), actor, TODAY)).toEqual({ ok: false, error: "notFound" }); // another child
    expect(await cancelStudentLeave(sdb(), S, later.id, await studentOf(id.e3), actor, TODAY)).toEqual({ ok: true });
    const started = (await childLeaves(sdb(), await studentOf(id.e1)))[0];
    expect(started.status).toBe("APPROVED");
    expect(await cancelStudentLeave(sdb(), S, started.id, await studentOf(id.e1), actor, TODAY)).toEqual({ ok: false, error: "cannotCancel" });
    expect(await revokeStudentLeave(sdb(), S, who.st, started.id, null)).toEqual({ ok: false, error: "notFound" });
    expect(await revokeStudentLeave(sdb(), S, who.ct, started.id, "came to school")).toEqual({ ok: true });
    expect(await db.attendance.count({ where: { enrollmentId: id.e1, date: dateOnly(TODAY) } })).toBe(0); // the LEAVE mark is gone: mark again
    const log = await db.auditLog.findFirst({ where: { schoolId: S, entity: "StudentLeave", action: "LEAVE_REVOKE" } });
    expect(log).not.toBeNull();
  });

  it("another school sees nothing and can't apply for these students", async () => {
    expect(await studentLeaveList(forSchool(other), null, { status: "ALL", sectionId: null, year: 2026 })).toEqual([]);
    const any = (await studentLeaveList(sdb(), null, { status: "ALL", sectionId: null, year: 2026 }))[0];
    expect(await decideStudentLeave(forSchool(other), other, who.admin, any.id, { approve: true, note: null }, TODAY)).toEqual({ ok: false, error: "notFound" });
    expect(await applyStudentLeave(forSchool(other), other, actor, id.e3, { from: "2026-11-23", to: "2026-11-23", reason: "x y z" }, { sections: null, today: TODAY })).toMatchObject({ ok: false, error: "student" });
  });
});
