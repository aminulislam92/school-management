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
import { marksheetData } from "./marksheet";
import { sheetData } from "./sheets-data";
import { studentResults } from "./student-results";
import { admitCardData, seatPlanData } from "@/server/exams/admit-cards";
import { publishState } from "./publish-time";
import { addAdjustment, batchDetail, publishBatch, removeAdjustment, rescheduleBatch, reviewBatches, unpublishBatch } from "./review";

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
    await db.resultAdjustment.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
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
    expect(r.ok && r.noReligion).toEqual([]); // Islam and Hinduism both set up
    // a Buddhist student: no Buddhism subject in the class — named before processing
    await db.student.update({ where: { id: (await db.enrollment.findUniqueOrThrow({ where: { id: id.e3 } })).studentId }, data: { religion: "BUDDHIST" } });
    const b = await processReadiness(sdb(), target("EXAM", id.half));
    expect(b.ok && b.noReligion.map((x) => [x.roll, x.religion])).toEqual([[3, "BUDDHIST"]]);
    await db.student.update({ where: { id: (await db.enrollment.findUniqueOrThrow({ where: { id: id.e3 } })).studentId }, data: { religion: "HINDU" } });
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

describe("reviewing and publishing (T4.9)", () => {
  const admin = () => ({ id: id.admin, roles: ["ADMIN" as const] });
  let finalBatch: number;
  beforeAll(async () => {
    // roll 2 was absent in the annual Bangla exam (a mark row marked absent)
    await db.mark.create({ data: { schoolId: S, examSubjectId: await es(id.annual, id.bangla), enrollmentId: id.e2, isAbsent: true, enteredById: id.admin } });
    const r = await processResults(sdb(), S, target("FINAL"), id.admin, { allowMissing: true });
    if (!r.ok) throw new Error(r.error);
    finalBatch = r.batchId;
    // a class teacher of section A, and a teacher with no class
    const teacher = async (key: string, cls: boolean) => {
      const u = await db.user.create({ data: { schoolId: S, email: `${key}-${run}@x.test`, roles: { create: [{ role: "TEACHER" }, ...(cls ? [{ role: "CLASS_TEACHER" as const }] : [])] } } });
      const st = await db.staff.create({ data: { schoolId: S, userId: u.id, nameEn: key, designation: "Teacher", phone: cls ? "01700000001" : "01700000002" } });
      if (cls) await db.classTeacherAssignment.create({ data: { sessionId: id.session, sectionId: (await db.section.findFirstOrThrow({ where: { schoolId: S, classId: id.six } })).id, staffId: st.id } });
      return u.id;
    };
    id.ct = await teacher("ct", true);
    id.t = await teacher("t", false);
  });

  it("who sees what: admin all, class teacher own class, other teachers nothing", async () => {
    expect((await reviewBatches(sdb(), admin(), id.session)).map((b) => [b.kind, b.status])).toEqual([["FINAL", "PROCESSED"], ["EXAM", "PUBLISHED"]]);
    expect(await reviewBatches(sdb(), { id: id.ct, roles: ["TEACHER", "CLASS_TEACHER"] }, id.session)).toHaveLength(2);
    expect(await reviewBatches(sdb(), { id: id.t, roles: ["TEACHER"] }, id.session)).toEqual([]);
    expect(await batchDetail(sdb(), { id: id.t, roles: ["TEACHER"] }, finalBatch)).toBeNull();
    expect(await batchDetail(forSchool(other), admin(), finalBatch)).toBeNull();
    const d = (await batchDetail(sdb(), { id: id.ct, roles: ["CLASS_TEACHER"] }, finalBatch))!;
    expect([d.summary.students, d.summary.passed, d.canManage, d.weights?.map((w) => w.weight)]).toEqual([3, 1, false, [40, 60]]);
  });

  it("leaving an exam out for an absent student: rules, then counted after processing again", async () => {
    const input = { batchId: finalBatch, enrollmentId: id.e2, subjectKey: id.bangla, examId: id.annual, reason: " " };
    expect(await addAdjustment(sdb(), S, input, id.admin)).toEqual({ ok: false, error: "reason" });
    expect(await addAdjustment(sdb(), S, { ...input, subjectKey: id.math, reason: "Medical" }, id.admin)).toEqual({ ok: false, error: "notAbsent" });
    expect(await addAdjustment(sdb(), S, { ...input, reason: "Medical" }, id.admin)).toEqual({ ok: true });
    expect(await addAdjustment(sdb(), S, { ...input, reason: "Medical" }, id.admin)).toEqual({ ok: false, error: "already" });
    expect(await addAdjustment(forSchool(other), other, { ...input, reason: "Medical" }, id.admin)).toEqual({ ok: false, error: "notFound" });
    await processResults(sdb(), S, target("FINAL"), id.admin, { allowMissing: true });
    const d = (await batchDetail(sdb(), admin(), finalBatch))!;
    const bangla = d.results.find((r) => r.enrollment.id === id.e2)!.details.subjects.find((s) => s.code === "X101")!;
    // only the half-yearly counts now: 50 + 20 = 70 of 100, not absent any more
    expect([bangla.obtained, bangla.absent, bangla.leftOut]).toEqual([70, false, [id.annual]]);
    expect(d.adjustments).toHaveLength(1);
    expect(await db.auditLog.count({ where: { schoolId: S, action: "ADJUST" } })).toBe(1);
  });

  it("publish, then refuse changes; take back needs a reason", async () => {
    expect(await publishBatch(sdb(), S, finalBatch, id.admin)).toEqual({ ok: true });
    expect(await publishBatch(sdb(), S, finalBatch, id.admin)).toEqual({ ok: false, error: "alreadyPublished" });
    const b = await db.resultBatch.findUniqueOrThrow({ where: { id: finalBatch } });
    expect([b.status, b.publishedById, !!b.publishedAt]).toEqual(["PUBLISHED", id.admin, true]);
    const adj = await db.resultAdjustment.findFirstOrThrow({ where: { schoolId: S } });
    expect(await addAdjustment(sdb(), S, { batchId: finalBatch, enrollmentId: id.e2, subjectKey: id.bangla, examId: id.annual, reason: "Medical again" }, id.admin)).toEqual({ ok: false, error: "published" });
    expect(await unpublishBatch(sdb(), S, finalBatch, "", id.admin)).toEqual({ ok: false, error: "reason" });
    expect(await unpublishBatch(forSchool(other), other, finalBatch, "Wrong marks", id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await unpublishBatch(sdb(), S, finalBatch, "Wrong marks", id.admin)).toEqual({ ok: true });
    expect((await db.resultBatch.findUniqueOrThrow({ where: { id: finalBatch } })).status).toBe("PROCESSED");
    expect(await removeAdjustment(forSchool(other), other, adj.id, id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await removeAdjustment(sdb(), S, adj.id, id.admin)).toEqual({ ok: true });
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: { in: ["ResultBatch", "Result"] }, action: { in: ["PUBLISH", "UNPUBLISH", "UNADJUST"] } }, select: { action: true } });
    expect(logs.map((l) => l.action).sort()).toEqual(["PUBLISH", "UNADJUST", "UNPUBLISH"]);
  });

  it("scheduled publishing: hidden until the time, can't process; move the time or cancel (T4.9a)", async () => {
    const at = new Date(Date.now() + 2 * 86_400_000);
    expect(await rescheduleBatch(sdb(), S, finalBatch, at, id.admin)).toEqual({ ok: false, error: "notScheduled" });
    expect(await publishBatch(sdb(), S, finalBatch, id.admin, at)).toEqual({ ok: true });
    const b = await db.resultBatch.findUniqueOrThrow({ where: { id: finalBatch } });
    expect([b.status, b.publishedAt?.getTime(), publishState(b, new Date())]).toEqual(["PUBLISHED", at.getTime(), "SCHEDULED"]);
    expect(await processResults(sdb(), S, target("FINAL"), id.admin, { allowMissing: true })).toEqual({ ok: false, error: "published" });
    const later = new Date(at.getTime() + 3600_000);
    expect(await rescheduleBatch(forSchool(other), other, finalBatch, later, id.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await rescheduleBatch(sdb(), S, finalBatch, later, id.admin)).toEqual({ ok: true });
    expect((await db.resultBatch.findUniqueOrThrow({ where: { id: finalBatch } })).publishedAt?.getTime()).toBe(later.getTime());
    expect(await unpublishBatch(sdb(), S, finalBatch, "Date moved by the board", id.admin)).toEqual({ ok: true });
    expect((await db.resultBatch.findUniqueOrThrow({ where: { id: finalBatch } })).publishedAt).toBeNull();
    const logs = await db.auditLog.findMany({ where: { schoolId: S, entity: "ResultBatch", action: { in: ["SCHEDULE", "RESCHEDULE", "UNSCHEDULE"] } }, select: { action: true } });
    expect(logs.map((l) => l.action).sort()).toEqual(["RESCHEDULE", "SCHEDULE", "UNSCHEDULE"]);
  });

  it("marksheets (T4.10): who may print, draft until visible, each exam's marks for weighted", async () => {
    const now = new Date();
    const all = (await marksheetData(sdb(), admin(), { batchId: finalBatch }, now))!;
    expect([all.students.map((x) => x.roll), all.batch.draft, all.weights?.length]).toEqual([[1, 2, 3], true, 2]);
    const one = all.students[0];
    const bangla = one.subjects.find((x) => x.code === "X101")!;
    expect(bangla.perExam!.map((e) => [e.obtained, e.full])).toEqual([[85, 100], [93, 100]]);
    expect(all.scale.length).toBeGreaterThan(0);
    const r2 = await db.result.findFirstOrThrow({ where: { batchId: finalBatch, enrollmentId: id.e2 } });
    const solo = (await marksheetData(sdb(), { id: id.ct, roles: ["CLASS_TEACHER"] }, { resultId: r2.id }, now))!;
    expect([solo.students.length, solo.students[0].roll, solo.students[0].subjects.find((x) => x.code === "X101")!.perExam![1].leftOut]).toEqual([1, 2, true]); // still left out in this snapshot (not processed since the undo)
    expect(await marksheetData(sdb(), { id: id.t, roles: ["TEACHER"] }, { resultId: r2.id }, now)).toBeNull();
    expect(await marksheetData(forSchool(other), admin(), { resultId: r2.id }, now)).toBeNull();
    await publishBatch(sdb(), S, finalBatch, id.admin);
    expect((await marksheetData(sdb(), admin(), { resultId: r2.id }, new Date(Date.now() + 1000)))!.batch.draft).toBe(false);
  });

  it("result lists (T4.11): tabulation, merit, failed for the admin and the class teacher only", async () => {
    const now = new Date();
    const d = (await sheetData(sdb(), admin(), finalBatch, undefined, now))!;
    expect(d.tabulation.subjects.map((s) => s.code)).toEqual(["X101", "X109", "X111", "X112"]);
    expect(d.tabulation.rows.map((r) => [r.roll, r.cells.map((c) => c !== null)])).toEqual([[1, [true, true, true, false]], [2, [true, true, true, false]], [3, [true, true, false, true]]]);
    expect([d.merit.map((r) => r.roll), d.failed.map((r) => r.roll)]).toEqual([[1], [2, 3]]);
    expect((await sheetData(sdb(), { id: id.ct, roles: ["CLASS_TEACHER"] }, finalBatch, undefined, now))!.failed).toHaveLength(2);
    expect(await sheetData(sdb(), { id: id.t, roles: ["TEACHER"] }, finalBatch, undefined, now)).toBeNull();
    expect(await sheetData(forSchool(other), admin(), finalBatch, undefined, now)).toBeNull();
  });
});

describe("admit cards and seat plan (T4.12)", () => {
  it("each student's own subjects, by date; only the exam's classes; another school sees nothing", async () => {
    await db.examSubject.update({ where: { id: await es(id.half, id.math) }, data: { examDate: new Date("2026-06-10") } });
    await db.examSubject.update({ where: { id: await es(id.half, id.bangla) }, data: { examDate: new Date("2026-06-12") } });
    const d = (await admitCardData(sdb(), id.half, { classId: id.six }))!;
    expect(d.cards.map((c) => c.roll)).toEqual([1, 2, 3]);
    // math first (earlier date), then bangla, then the religion subject without a date
    expect(d.cards[0].routine.map((r) => [r.code, r.date])).toEqual([["X109", "2026-06-10"], ["X101", "2026-06-12"], ["X111", null]]);
    expect(d.cards[2].routine.map((r) => r.code)).toEqual(["X109", "X101", "X112"]); // Hindu student: Hindu religion
    expect(await admitCardData(sdb(), id.half, { classId: id.eight })).toBeNull(); // class not in this exam
    const one = (await admitCardData(sdb(), id.half, { studentId: (await db.enrollment.findUniqueOrThrow({ where: { id: id.e2 } })).studentId }))!;
    expect(one.cards.map((c) => c.roll)).toEqual([2]);
    expect(await admitCardData(forSchool(other), id.half, { classId: id.six })).toBeNull();
  });

  it("seat plan for the chosen classes; rooms in order; short seats counted", async () => {
    const p = (await seatPlanData(sdb(), id.half, [id.six], [{ name: "101", seats: 2 }, { name: "102", seats: 5 }], false))!;
    expect(p.seats.map((x) => `${x.room}/${x.seat}:${x.student.roll}`)).toEqual(["101/1:1", "101/2:2", "102/1:3"]);
    expect((await seatPlanData(sdb(), id.half, [id.six], [{ name: "101", seats: 1 }], false))!.short).toBe(2);
    expect((await seatPlanData(sdb(), id.half, [id.eight], [{ name: "101", seats: 5 }], false))!.students).toBe(0);
    expect(await seatPlanData(forSchool(other), id.half, [id.six], [{ name: "101", seats: 5 }], false)).toBeNull();
  });
});

describe("a student's results on the profile (T4.14)", () => {
  it("published ones for everyone, drafts only with withDrafts; final result last", async () => {
    const studentId = (await db.enrollment.findUniqueOrThrow({ where: { id: id.e2 } })).studentId;
    const now = new Date(Date.now() + 1000);
    const all = await studentResults(sdb(), studentId, now, { withDrafts: true });
    expect(all).toHaveLength(1);
    expect(all[0].results.map((r) => [r.kind, r.state])).toEqual([["EXAM", "PUBLISHED"], ["FINAL", "PUBLISHED"]]);
    const half = all[0].results[0];
    // the half-yearly batch was marked PUBLISHED without a time in an earlier test: not visible
    expect([half.visible, half.subjects.map((x) => x.code)]).toEqual([false, ["X101", "X109", "X111"]]);
    const pub = await studentResults(sdb(), studentId, now);
    expect(pub[0].results.map((r) => r.kind)).toEqual(["FINAL"]);
    expect(await studentResults(forSchool(other), studentId, now, { withDrafts: true })).toEqual([]);
  });
});

