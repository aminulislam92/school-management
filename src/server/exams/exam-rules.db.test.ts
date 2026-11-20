// npm run test:db — T9.1: subjects taught but not always examined. Marks needed / optional /
// none, counts in results, in the routine — the class's default, changed per exam; each exam
// keeps its own copy, so a later change to the class's setup doesn't change it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { admitCardData } from "./admit-cards";
import { parseExamForm, parseSubjectGrid } from "./exam-schema";
import { createExam, saveExamSubjects } from "./exams";
import { myMarkSheets } from "./marks";
import { processResults } from "@/server/results/process";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const admin = () => ({ id: id.admin, roles: ["ADMIN"] as const });
const es = (subjectId: number) => db.examSubject.findFirstOrThrow({ where: { examId: id.exam, subjectId } });
const results = async () => {
  const r = await processResults(sdb(), S, { sessionId: id.session, classId: id.six, kind: "EXAM", examId: id.exam }, id.admin);
  if (!r.ok) throw new Error(JSON.stringify(r));
  const rows = await db.result.findMany({ where: { batchId: r.batchId }, include: { enrollment: { select: { roll: true } } }, orderBy: { enrollment: { roll: "asc" } } });
  return rows.map((x) => ({
    roll: x.enrollment.roll, passed: x.isPassed,
    subjects: (x.details as { subjects: { code: string; kind: string }[] }).subjects.map((s) => `${s.code}:${s.kind}`).sort(),
  }));
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `ER ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `er-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "নিয়ম", nameEn: "Rules School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`er-${run}`);
  other = await make(`er2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  const subject = async (code: string, nameEn: string) => (await db.subject.create({ data: { schoolId: S, code, nameBn: nameEn, nameEn } })).id;
  id.bangla = await subject("R101", "Bangla");
  id.pe = await subject("R147", "Physical Education");
  id.art = await subject("R148", "Arts");
  id.club = await subject("R199", "Club");
  await db.classSubject.createMany({ data: [
    { classId: id.six, subjectId: id.bangla, writtenFull: 100, writtenPass: 33, sortOrder: 1 },
    // marked by the teacher in the field, outside pass/fail, no written exam
    { classId: id.six, subjectId: id.pe, writtenFull: 50, writtenPass: 17, sortOrder: 2, countsInResult: false, inRoutine: false },
    // marks when the teacher gives them
    { classId: id.six, subjectId: id.art, writtenFull: 50, writtenPass: 17, sortOrder: 3, countsInResult: false, marksMode: "OPTIONAL", inRoutine: false },
    // only taught
    { classId: id.six, subjectId: id.club, writtenFull: 50, writtenPass: 17, sortOrder: 4, countsInResult: false, marksMode: "NONE", inRoutine: false },
  ] });
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  const student = async (code: string, roll: number) => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: code, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: id.six, sectionId: id.sec, roll } })).id;
  };
  id.e1 = await student("ER-1", 1);
  id.e2 = await student("ER-2", 2);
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

describe("subjects taught but not always examined (T9.1)", () => {
  it("an exam copies the switches and who sits each subject", async () => {
    const p = parseExamForm({ name: "Half yearly", type: "HALF_YEARLY", sessionId: String(id.session), startDate: "", endDate: "", classIds: [String(id.six)] });
    if (!p.ok) throw new Error("form");
    const ex = await createExam(sdb(), S, p.data, id.admin);
    if (!ex.ok) throw new Error("exam");
    id.exam = ex.id;
    const rows = await db.examSubject.findMany({ where: { examId: ex.id }, orderBy: { subjectId: "asc" }, select: { subjectId: true, marksMode: true, inRoutine: true, sits: true } });
    expect(rows).toEqual([
      { subjectId: id.bangla, marksMode: "REQUIRED", inRoutine: true, sits: [{ type: "COMPULSORY", groupId: null, counts: true }] },
      { subjectId: id.pe, marksMode: "REQUIRED", inRoutine: false, sits: [{ type: "COMPULSORY", groupId: null, counts: false }] },
      { subjectId: id.art, marksMode: "OPTIONAL", inRoutine: false, sits: [{ type: "COMPULSORY", groupId: null, counts: false }] },
      { subjectId: id.club, marksMode: "NONE", inRoutine: false, sits: [{ type: "COMPULSORY", groupId: null, counts: false }] },
    ]);
  });

  it("no sheet for 'no marks'; the admit card has only the routine's subjects", async () => {
    const sheets = (await myMarkSheets(sdb(), admin(), id.exam))!.sheets.map((s) => s.subject.code).sort();
    expect(sheets).toEqual(["R101", "R147", "R148"]);
    const cards = (await admitCardData(sdb(), id.exam, { classId: id.six }))!;
    expect(cards.cards[0].routine.map((r) => r.code)).toEqual(["R101"]);
  });

  it("results: optional marks left blank aren't there; uncounted subjects are EXTRA; nothing is missing", async () => {
    const mark = async (subjectId: number, enrollmentId: number, written: string) =>
      db.mark.create({ data: { schoolId: S, examSubjectId: (await es(subjectId)).id, enrollmentId, written, enteredById: id.admin } });
    await mark(id.bangla, id.e1, "70");
    await mark(id.bangla, id.e2, "60");
    await mark(id.pe, id.e1, "40");
    await mark(id.pe, id.e2, "35");
    await mark(id.art, id.e1, "45"); // the second student got no art marks
    expect(await results()).toEqual([
      { roll: 1, passed: true, subjects: ["R101:COMPULSORY", "R147:EXTRA", "R148:EXTRA"] },
      { roll: 2, passed: true, subjects: ["R101:COMPULSORY", "R147:EXTRA"] },
    ]);
  });

  it("this exam may change a switch; the class's setup later doesn't change the exam", async () => {
    const pe = await es(id.pe);
    const art = await es(id.art);
    const g = parseSubjectGrid({
      [`${pe.id}:writtenFull`]: "50", [`${pe.id}:rules`]: "1", [`${pe.id}:marksMode`]: "REQUIRED", [`${pe.id}:counts`]: "on", [`${pe.id}:inRoutine`]: "on",
      [`${art.id}:writtenFull`]: "50", [`${art.id}:rules`]: "1", [`${art.id}:marksMode`]: "NONE",
    }, [pe.id, art.id]);
    if (!g.ok) throw new Error("grid");
    // Arts has marks: it can't become "no marks"
    expect(await saveExamSubjects(sdb(), S, id.exam, id.six, g.rows, id.admin)).toEqual({ ok: false, errors: { [art.id]: "noneWithMarks" } });
    const peOnly = parseSubjectGrid({ [`${pe.id}:writtenFull`]: "50", [`${pe.id}:rules`]: "1", [`${pe.id}:marksMode`]: "REQUIRED", [`${pe.id}:counts`]: "on", [`${pe.id}:inRoutine`]: "on" }, [pe.id]);
    if (!peOnly.ok) throw new Error("grid");
    expect(await saveExamSubjects(sdb(), S, id.exam, id.six, peOnly.rows, id.admin)).toEqual({ ok: true, changed: 1 });
    // the class's setup changes afterwards (Bangla no longer counts): this exam keeps its own copy
    await db.classSubject.updateMany({ where: { classId: id.six, subjectId: id.bangla }, data: { countsInResult: false } });
    expect(await results()).toEqual([
      { roll: 1, passed: true, subjects: ["R101:COMPULSORY", "R147:COMPULSORY", "R148:EXTRA"] },
      { roll: 2, passed: true, subjects: ["R101:COMPULSORY", "R147:COMPULSORY"] },
    ]);
    expect((await admitCardData(sdb(), id.exam, { classId: id.six }))!.cards[0].routine.map((r) => r.code).sort()).toEqual(["R101", "R147"]);
  });

  it("another school can't change this exam", async () => {
    const pe = await es(id.pe);
    const g = parseSubjectGrid({ [`${pe.id}:writtenFull`]: "50" }, [pe.id]);
    if (!g.ok) throw new Error("grid");
    expect(await saveExamSubjects(forSchool(other), other, id.exam, id.six, g.rows, id.admin)).toEqual({ ok: false, errors: { 0: "changed" } });
  });
});
