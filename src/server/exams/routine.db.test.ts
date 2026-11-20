// npm run test:db — T9.2: the exam routine. The usual sitting, dates and own sittings per subject
// across the classes, the grid's warnings (off day, outside the dates, clash, undated), the
// guardian portal's view (only what the child sits) and that another school can't read it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseRoutineForm } from "@/server/services/exam-routine";
import { parseExamForm } from "./exam-schema";
import { createExam } from "./exams";
import { childExamRoutines, examRoutine, saveExamSitting, saveRoutine } from "./routine";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const save = async (fields: Record<string, string>) => {
  const p = parseRoutineForm(fields, [id.bangla, id.math]);
  if (!p.ok) throw new Error(JSON.stringify(p.errors));
  return saveRoutine(sdb(), S, id.exam, p.changes, id.admin);
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rt-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "রুটিন", nameEn: "Routine School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`rt-${run}`);
  other = await make(`rt2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.schoolSetting.updateMany({ where: { schoolId: S }, data: { weeklyHolidays: ["FRI"] } });
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  const subject = async (code: string, nameEn: string) => (await db.subject.create({ data: { schoolId: S, code, nameBn: nameEn, nameEn } })).id;
  id.bangla = await subject("T101", "Bangla");
  id.math = await subject("T109", "Mathematics");
  id.pe = await subject("T147", "Physical Education");
  for (const classId of [id.six, id.seven]) {
    await db.classSubject.createMany({ data: [
      { classId, subjectId: id.bangla, writtenFull: 100, writtenPass: 33, sortOrder: 1 },
      { classId, subjectId: id.math, writtenFull: 100, writtenPass: 33, sortOrder: 2 },
      { classId, subjectId: id.pe, writtenFull: 50, writtenPass: 17, sortOrder: 3, countsInResult: false, inRoutine: false },
    ] });
  }
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  const s = await db.student.create({ data: { schoolId: S, studentCode: "RT-1", nameBn: "RT-1", nameEn: "RT-1", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
  id.e1 = (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.six, sectionId: id.sec, roll: 1 } })).id;
  // 2026-06-07 is a Sunday, 2026-06-12 a Friday
  const p = parseExamForm({ name: "Half yearly", type: "HALF_YEARLY", sessionId: String(id.session), startDate: "2026-06-07", endDate: "2026-06-11", classIds: [String(id.six), String(id.seven)] });
  if (!p.ok) throw new Error("form");
  const ex = await createExam(sdb(), S, p.data, id.admin);
  if (!ex.ok) throw new Error("exam");
  id.exam = ex.id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.boardCandidateSubject.deleteMany({ where });
    await db.boardCandidate.deleteMany({ where });
    await db.boardFeeRule.deleteMany({ where });
    await db.mark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.invoiceLine.deleteMany({ where: { invoice: where } });
    await db.invoice.deleteMany({ where });
    await db.leaveType.deleteMany({ where });
    await db.feeType.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.enrollmentSubject.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.subject.deleteMany({ where: { ...where, paperOfId: { not: null } } });
    await db.subject.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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
    await db.group.deleteMany({ where });
    await db.schoolClass.deleteMany({ where });
    await db.schoolSetting.deleteMany({ where });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("the exam routine (T9.2)", () => {
  it("lists only subjects in the routine; nothing dated yet", async () => {
    const r = (await examRoutine(sdb(), id.exam))!;
    expect(r.subjects.map((s) => s.code)).toEqual(["T101", "T109"]);
    expect(r.subjects[0].classIds.sort()).toEqual([id.six, id.seven].sort());
    expect(r.routine.dates).toEqual([]);
    expect(r.routine.warnings.filter((w) => w.kind === "undated")).toHaveLength(4);
  });

  it("the usual sitting is saved and audited", async () => {
    expect(await saveExamSitting(sdb(), S, id.exam, { start: "10:00", end: "13:00" }, id.admin)).toEqual({ ok: true, changed: true });
    expect(await saveExamSitting(sdb(), S, id.exam, { start: "10:00", end: "13:00" }, id.admin)).toEqual({ ok: true, changed: false });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Exam" }, orderBy: { id: "desc" } });
    expect(log.entityId).toContain("Half yearly");
  });

  it("one subject's date goes to every class; an own sitting; warnings for a day off", async () => {
    const r = await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:date`]: "2026-06-12", [`s:${id.math}:start`]: "14:00", [`s:${id.math}:end`]: "16:00" });
    expect(r).toEqual({ ok: true, changed: 4 });
    const g = (await examRoutine(sdb(), id.exam))!;
    expect(g.routine.dates.map((d) => d.date)).toEqual(["2026-06-07", "2026-06-12"]);
    expect(g.routine.dates[0].cells[id.six].map((i) => i.code)).toEqual(["T101"]);
    expect(g.routine.dates[1].cells[id.seven][0]).toMatchObject({ code: "T109", start: "14:00", end: "16:00", own: true });
    const kinds = g.routine.warnings.map((w) => `${w.kind}:${w.classId === id.six ? 6 : 7}`).sort();
    expect(kinds).toEqual(["offDay:6", "offDay:7", "outside:6", "outside:7"]);
    expect(await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:date`]: "2026-06-12", [`s:${id.math}:start`]: "14:00", [`s:${id.math}:end`]: "16:00" })).toEqual({ ok: true, changed: 0 });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "ExamSubject" }, orderBy: { id: "desc" } });
    expect(log.entityId).toContain("routine");
  });

  it("classes with different dates: empty keeps them, a date sets them all", async () => {
    await db.examSubject.updateMany({ where: { examId: id.exam, subjectId: id.math, classId: id.seven }, data: { examDate: new Date("2026-06-10") } });
    const g = (await examRoutine(sdb(), id.exam))!;
    const math = g.subjects.find((s) => s.code === "T109")!;
    expect(math.mixedDate).toBe(true);
    expect(await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:mixedDate`]: "1", [`s:${id.math}:start`]: "14:00", [`s:${id.math}:end`]: "16:00" })).toEqual({ ok: true, changed: 0 });
    expect(await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:date`]: "2026-06-09", [`s:${id.math}:start`]: "14:00", [`s:${id.math}:end`]: "16:00" })).toEqual({ ok: true, changed: 2 });
    const after = (await examRoutine(sdb(), id.exam))!;
    expect(after.routine.warnings).toEqual([]);
  });

  it("the same sitting on one day is a clash", async () => {
    await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:date`]: "2026-06-07" });
    const g = (await examRoutine(sdb(), id.exam))!;
    expect(g.routine.warnings.filter((w) => w.kind === "clash")).toHaveLength(2);
    await save({ [`s:${id.bangla}:date`]: "2026-06-07", [`s:${id.math}:date`]: "2026-06-09" });
  });

  it("the portal: the child's exam, by date, with the usual sitting", async () => {
    const x = await childExamRoutines(sdb(), id.e1, "2026-06-01");
    expect(x).toHaveLength(1);
    expect(x[0].items.map((i) => [i.date, i.code, i.start, i.end])).toEqual([
      ["2026-06-07", "T101", "10:00", "13:00"],
      ["2026-06-09", "T109", "10:00", "13:00"],
    ]);
    expect(await childExamRoutines(sdb(), id.e1, "2026-07-01")).toEqual([]);
  });

  it("another school can't read it", async () => {
    expect(await examRoutine(forSchool(other), id.exam)).toBeNull();
    expect(await childExamRoutines(forSchool(other), id.e1, "2026-06-01")).toEqual([]);
  });
});
