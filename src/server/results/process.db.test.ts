// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm } from "@/server/exams/exam-schema";
import { createExam } from "@/server/exams/exams";
import { parseConfigForm } from "./config-schema";
import { saveResultConfig } from "./config";
import { processReadiness, processResults } from "./process";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);


beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `PRC ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `prc-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "পরীক্ষা", nameEn: "Exam School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`prc-${run}`);
  other = await make(`prc2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.college = (await db.academicSession.create({ data: { schoolId: S, name: "2026-27", type: "COLLEGE", isCurrent: true, startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  id.eight = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 11 } })).id;
  const subject = async (code: string, nameEn: string) => (await db.subject.create({ data: { schoolId: S, code: `${code}`, nameBn: nameEn, nameEn } })).id;
  id.bangla = await subject("X101", "Bangla");
  id.math = await subject("X109", "Math");
  id.science = await subject("X127", "Science");
  await db.classSubject.createMany({ data: [
    { classId: id.six, subjectId: id.bangla, writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, sortOrder: 1 },
    { classId: id.six, subjectId: id.math, writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, sortOrder: 2 },
    { classId: id.seven, subjectId: id.bangla, writtenFull: 100, writtenPass: 33, sortOrder: 1 },
  ] });
  const sec = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  const st = await db.student.create({ data: { schoolId: S, studentCode: "2026-0001", nameBn: "ক", nameEn: "K", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-03") } });
  id.e1 = (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: id.six, sectionId: sec, roll: 1 } })).id;
}, 60_000);


afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.mark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.resultConfigWeight.deleteMany({ where: { resultConfig: where } });
    await db.resultConfig.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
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

const exam = async (name: string) => {
  const p = parseExamForm({ name, type: "OTHER", sessionId: String(id.session), startDate: "", endDate: "", classIds: [String(id.six)] });
  if (!p.ok) throw new Error("form");
  const r = await createExam(sdb(), S, p.data, id.admin);
  if (!r.ok) throw new Error("exam");
  return r.id;
};
const es = async (examId: number, subjectId: number) => (await db.examSubject.findFirstOrThrow({ where: { examId, subjectId } })).id;
const mark = async (examId: number, subjectId: number, enrollmentId: number, written: number, mcq: number | null = null) =>
  db.mark.create({ data: { schoolId: S, examSubjectId: await es(examId, subjectId), enrollmentId, written: String(written), mcq: mcq === null ? null : String(mcq), enteredById: id.admin } });
const target = (kind: "EXAM" | "FINAL", examId?: number) => ({ sessionId: id.session, classId: id.six, kind, examId });
const results = async (batchId: number) =>
  (await db.result.findMany({ where: { batchId }, orderBy: { meritPosition: "asc" }, include: { enrollment: { select: { roll: true } } } })).map((r) => [r.enrollment.roll, r.gpa.toFixed(2), r.letterGrade, r.isPassed, r.totalMarks.toFixed(2), r.meritPosition]);

describe("processing results", () => {
  beforeAll(async () => {
    const sec = (await db.section.findFirstOrThrow({ where: { schoolId: S, classId: id.six } })).id;
    const student = async (code: string, roll: number, religion: "ISLAM" | "HINDU") => {
      const st = await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: `S${roll}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion, admissionDate: new Date("2026-01-03") } });
      return (await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId: id.six, sectionId: sec, roll } })).id;
    };
    id.e2 = await student("2026-0002", 2, "ISLAM");
    id.e3 = await student("2026-0003", 3, "HINDU");
    const rel = async (code: string, nameEn: string, religion: "ISLAM" | "HINDU") => {
      const sub = (await db.subject.create({ data: { schoolId: S, code, nameBn: nameEn, nameEn, religion } })).id;
      await db.classSubject.create({ data: { classId: id.six, subjectId: sub, type: "RELIGION", writtenFull: 100, writtenPass: 33, sortOrder: 5 } });
      return sub;
    };
    id.islam = await rel("X111", "Islam", "ISLAM");
    id.hindu = await rel("X112", "Hindu", "HINDU");
    id.half = await exam("Half-yearly");
    id.annual = await exam("Annual");
    // half-yearly: everyone
    await mark(id.half, id.bangla, id.e1, 60, 25); await mark(id.half, id.math, id.e1, 55, 20); await mark(id.half, id.islam, id.e1, 90);
    await mark(id.half, id.bangla, id.e2, 50, 20); await mark(id.half, id.math, id.e2, 60, 25); await mark(id.half, id.islam, id.e2, 80);
    await mark(id.half, id.bangla, id.e3, 20, 5); await mark(id.half, id.math, id.e3, 40, 15);
    // annual: only roll 1 so far
    await mark(id.annual, id.bangla, id.e1, 65, 28); await mark(id.annual, id.math, id.e1, 60, 25); await mark(id.annual, id.islam, id.e1, 95);
  });

  it("before processing: who has no marks yet (religion subjects only for that religion)", async () => {
    const r = await processReadiness(sdb(), target("EXAM", id.half));
    expect(r.ok && [r.students, r.missing.map((m) => [m.subjectCode, m.count])]).toEqual([3, [["X112", 1]]]);
  });

  it("one exam: refuses with marks missing unless told; GPAs and the merit list", async () => {
    expect(await processResults(sdb(), S, target("EXAM", id.half), id.admin)).toEqual({ ok: false, error: "missing", missing: 1 });
    const r = await processResults(sdb(), S, target("EXAM", id.half), id.admin, { allowMissing: true });
    if (!r.ok) throw new Error(r.error);
    expect([r.students, r.passed, r.missing]).toEqual([3, 2, 1]);
    // roll 1: 5 + 4 + 5 = 14 / 3 = 4.67, 250 marks; roll 2: 4 + 5 + 5 = 4.67, 235 → second; roll 3 F
    expect(await results(r.batchId)).toEqual([[1, "4.67", "A", true, "250.00", 1], [2, "4.67", "A", true, "235.00", 2], [3, "0.00", "F", false, "80.00", 3]]);
    const d = (await db.result.findFirstOrThrow({ where: { batchId: r.batchId, enrollmentId: id.e3 } })).details as { subjects: { code: string; letter: string; failedParts: string[]; missing: boolean }[] };
    expect(d.subjects.map((x) => [x.code, x.letter, x.failedParts, x.missing])).toEqual([["X101", "F", ["written", "mcq"], false], ["X109", "B", [], false], ["X112", "F", ["written"], true]]);
    id.halfBatch = r.batchId;
  });

  it("final result needs the result rules; weighted 40/60 from both exams", async () => {
    expect(await processResults(sdb(), S, target("FINAL"), id.admin)).toEqual({ ok: false, error: "noConfig" });
    const scale = (await db.gradeScale.findFirstOrThrow({ where: { schoolId: S, isDefault: true } })).id;
    const cfg = parseConfigForm({ method: "WEIGHTED", gradeScaleId: String(scale), [`weight:${id.half}`]: "40", [`weight:${id.annual}`]: "60" });
    if (!cfg.ok) throw new Error("cfg");
    await saveResultConfig(sdb(), S, id.session, id.six, [], cfg.data, id.admin);
    const r = await processResults(sdb(), S, target("FINAL"), id.admin, { allowMissing: true });
    if (!r.ok) throw new Error(r.error);
    // roll 1: Bangla 63 + 26.8 = 89.8, Math 58 + 23 = 81, Islam 93 → all A+ → 5.00; the others miss the annual → F
    const rows = await results(r.batchId);
    expect(rows[0]).toEqual([1, "5.00", "A+", true, "263.80", 1]);
    expect(rows.slice(1).map((x) => x[3])).toEqual([false, false]);
    const d = (await db.result.findFirstOrThrow({ where: { batchId: r.batchId, enrollmentId: id.e1 } })).details as { subjects: { code: string; perExam: Record<number, { percent: number }[]> }[] };
    expect(d.subjects[0].perExam[id.half][0].percent).toBe(85);
  });

  it("processing again replaces the snapshot; a published batch can't be processed again", async () => {
    await mark(id.half, id.hindu, id.e3, 70);
    const r = await processResults(sdb(), S, target("EXAM", id.half), id.admin);
    expect(r).toMatchObject({ ok: true, batchId: id.halfBatch, missing: 0 });
    expect(await db.result.count({ where: { batchId: id.halfBatch } })).toBe(3);
    await db.resultBatch.update({ where: { id: id.halfBatch }, data: { status: "PUBLISHED" } });
    expect(await processResults(sdb(), S, target("EXAM", id.half), id.admin)).toEqual({ ok: false, error: "published" });
    expect(await processResults(forSchool(other), other, target("EXAM", id.half), id.admin)).toEqual({ ok: false, error: "class" });
  });
});
