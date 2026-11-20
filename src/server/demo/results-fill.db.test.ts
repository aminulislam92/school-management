// npm run test:db — the result demo (npm run demo:results): its exams and rules are made, every
// sitting student gets marks, two sections come out as Excel files that the marks upload takes,
// and the results the real processing makes for the planned students are exactly the ones the
// README promises.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { previewSectionUpload, saveSectionUpload } from "@/server/exams/section-marks";
import { processReadiness, processResults } from "@/server/results/process";
import { fillResultsDemo, resultsReadme, type ResultsDemo } from "./results-fill";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const admin = () => ({ id: id.admin, roles: ["ADMIN" as const] });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RDM ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rdm-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `rdm-${run}`, nameBn: "রেজাল্ট ডেমো", nameEn: "Result Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `rdm-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.nine = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 12 } })).id;

  const subject = async (code: string, nameEn: string, extra: { religion?: "ISLAM" | "HINDU"; paperOfId?: number } = {}) =>
    (await db.subject.create({ data: { schoolId: S, code, nameBn: nameEn, nameEn, ...extra } })).id;
  id.bangla = await subject("X100", "Bangla");
  id.bangla1 = await subject("X101", "Bangla 1st", { paperOfId: id.bangla });
  id.bangla2 = await subject("X102", "Bangla 2nd", { paperOfId: id.bangla });
  id.math = await subject("X109", "Math");
  id.islam = await subject("X111", "Islam", { religion: "ISLAM" });
  id.hindu = await subject("X112", "Hindu", { religion: "HINDU" });
  id.agri = await subject("X134", "Agriculture");
  const cs = (classId: number, subjectId: number, sortOrder: number, type: "COMPULSORY" | "RELIGION" | "OPTIONAL" = "COMPULSORY", written = true) => ({
    classId, subjectId, type, sortOrder, ...(written && type !== "RELIGION" ? { writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10 } : { writtenFull: 100, writtenPass: 33 }),
  });
  await db.classSubject.createMany({ data: [
    cs(id.six, id.bangla1, 1), cs(id.six, id.bangla2, 2), cs(id.six, id.math, 3), cs(id.six, id.islam, 4, "RELIGION"), cs(id.six, id.hindu, 5, "RELIGION"),
    cs(id.nine, id.bangla1, 1), cs(id.nine, id.bangla2, 2), cs(id.nine, id.math, 3), cs(id.nine, id.islam, 4, "RELIGION"), cs(id.nine, id.hindu, 5, "RELIGION"), cs(id.nine, id.agri, 6, "OPTIONAL"),
  ] });

  let n = 0;
  const section = async (classId: number, name: string, students: number) => {
    const sec = (await db.section.create({ data: { schoolId: S, classId, name } })).id;
    for (let roll = 1; roll <= students; roll++) {
      n++;
      const st = await db.student.create({ data: { schoolId: S, studentCode: `R-${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: n % 3 ? "ISLAM" : "HINDU", admissionDate: new Date("2026-01-03") } });
      await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: id.session, classId, sectionId: sec, roll, optionalSubjectId: classId === id.nine ? id.agri : null } });
    }
    return sec;
  };
  id.sixA = await section(id.six, "A", 5);
  id.sixB = await section(id.six, "B", 3);
  id.nineKa = await section(id.nine, "ক", 8);
  id.nineKha = await section(id.nine, "খ", 3);
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.mark.deleteMany({ where });
  await db.result.deleteMany({ where });
  await db.resultBatch.deleteMany({ where });
  await db.resultConfigWeight.deleteMany({ where: { resultConfig: where } });
  await db.resultConfig.deleteMany({ where });
  await db.examSubject.deleteMany({ where: { exam: where } });
  await db.examClass.deleteMany({ where: { exam: where } });
  await db.exam.deleteMany({ where });
  await db.classSubject.deleteMany({ where: { class: where } });
  await db.subject.updateMany({ where, data: { paperOfId: null } });
  await db.subject.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("the result demo", () => {
  let d: ResultsDemo;
  beforeAll(async () => {
    d = await fillResultsDemo(sdb(), S, admin(), { seed: 7 });
  }, 60_000);

  it("makes the two exams and the rules: the annual exam up to class eight, 30/70 from class nine", async () => {
    expect(d.sessions).toHaveLength(1);
    const configs = await db.resultConfig.findMany({ where: { schoolId: S }, include: { weights: true } });
    const six = configs.find((c) => c.classId === id.six)!;
    const nine = configs.find((c) => c.classId === id.nine)!;
    expect(six.method).toBe("FINAL_ONLY");
    expect(six.finalExamId).toBe(d.sessions[0].exams.annual);
    expect(nine.method).toBe("WEIGHTED");
    expect(nine.weights.map((w) => [w.examId, Number(w.weightPercent)]).sort()).toEqual([[d.sessions[0].exams.half, 30], [d.sessions[0].exams.annual, 70]].sort());
  });

  it("plans the known cases (no 4th-subject or weighted case where there is none)", () => {
    expect(d.known.filter((k) => k.className === d.known.find((x) => !x.weighted)?.className).map((k) => k.case)).toEqual(["allAPlus", "partFail", "absent", "allAMinus"]);
    expect(d.known.filter((k) => k.weighted).map((k) => k.case)).toEqual(["allAPlus", "partFail", "absent", "allAMinus", "fourthBonus", "fourthFail", "weighted"]);
    expect(d.known.find((k) => k.weighted && k.case === "partFail")?.target).toBe("X101 Bangla 1st (সব পত্রে)");
    expect(resultsReadme("ডেমো", d)).toContain("| ক-1 |");
  });

  it("leaves the last section of each class to Excel, and the upload takes the files", async () => {
    expect(d.excel.map((e) => e.sectionId).sort()).toEqual([id.sixB, id.nineKha].sort());
    for (const e of d.excel) {
      expect(await db.mark.count({ where: { examSubject: { examId: e.examId }, enrollment: { sectionId: e.sectionId } } })).toBe(0);
      const file = e.buffer.buffer.slice(e.buffer.byteOffset, e.buffer.byteOffset + e.buffer.byteLength) as ArrayBuffer;
      const preview = await previewSectionUpload(sdb(), admin(), e.examId, e.sectionId, file);
      expect(preview.ok && preview.problems).toEqual([]);
      const saved = await saveSectionUpload(sdb(), S, admin(), e.examId, e.sectionId, file);
      expect(saved.ok).toBe(true);
    }
  });

  it("the processed results are the expected ones", async () => {
    for (const classId of [id.six, id.nine]) {
      const t = { sessionId: id.session, classId, kind: "FINAL" as const };
      const ready = await processReadiness(sdb(), t);
      expect(ready.ok && ready.missing).toEqual([]);
      const done = await processResults(sdb(), S, t, id.admin);
      expect(done.ok).toBe(true);
    }
    const got = await db.result.findMany({ where: { schoolId: S }, select: { gpa: true, letterGrade: true, isPassed: true, enrollment: { select: { student: { select: { studentCode: true } } } } } });
    const byCode = new Map(got.map((r) => [r.enrollment.student.studentCode, r]));
    const actual = d.known.map((k) => {
      const r = byCode.get(k.studentCode)!;
      return [k.case, k.weighted, { passed: r.isPassed, gpa: r.gpa.toFixed(2), letter: r.letterGrade }];
    });
    expect(actual).toEqual(d.known.map((k) => [k.case, k.weighted, k.expected]));
    expect(d.known.find((k) => k.weighted && k.case === "fourthBonus")?.expected.gpa).toBe("5.00"); // 3 compulsory: (4 × 3 + (5 − 2)) / 3 = 5.00
  });

  it("a second run replaces the marks instead of adding", async () => {
    const before = await db.mark.count({ where: { schoolId: S } });
    const again = await fillResultsDemo(sdb(), S, admin(), { seed: 7, excelSections: 0 });
    expect(again.excel).toHaveLength(0);
    expect(await db.exam.count({ where: { schoolId: S } })).toBe(2);
    expect(await db.mark.count({ where: { schoolId: S } })).toBe(before);
  }, 60_000);
});
