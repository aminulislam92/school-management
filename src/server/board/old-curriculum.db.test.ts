// npm run test:db — irregular candidates on the old curriculum (T8.8): subjects the class no
// longer has can be on their list, the school's exams get them as "irregular only", and regular
// students never see them.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm } from "@/server/exams/exam-schema";
import { createExam } from "@/server/exams/exams";
import { markSheet, myMarkSheets } from "@/server/exams/marks";
import { processResults } from "@/server/results/process";
import { CandidateInput } from "./board-schema";
import { addCandidate, boardSetup, subjectsFor } from "./candidates";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const admin = () => ({ id: id.admin, roles: ["ADMIN"] as const });
const exam = async (name: string) => {
  const p = parseExamForm({ name, type: "OTHER", sessionId: String(id.session), startDate: "", endDate: "", classIds: [String(id.ten)] });
  if (!p.ok) throw new Error("form");
  const ex = await createExam(sdb(), S, p.data, id.admin);
  if (!ex.ok) throw new Error("exam");
  return ex.id;
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `OLD ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `old-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "পুরনো", nameEn: "Old School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`old-${run}`);
  other = await make(`old2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.prev = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.ten = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, level: "SECONDARY" }, orderBy: { order: "desc" } })).id;
  // the current curriculum: Math. The old one also had Career Education (switched off, its own
  // split) and a two-paper Old Science (switched off, no split: 100 written)
  id.math = (await db.subject.create({ data: { schoolId: S, code: "O109", nameBn: "গণিত", nameEn: "Math" } })).id;
  id.career = (await db.subject.create({ data: { schoolId: S, code: "O156", nameBn: "ক্যারিয়ার", nameEn: "Career", stage: "SECONDARY", isActive: false, oldSplit: { writtenFull: 50, writtenPass: 17, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 } } })).id;
  id.sci = (await db.subject.create({ data: { schoolId: S, code: "O127", nameBn: "পুরনো বিজ্ঞান", nameEn: "Old Science", stage: "SECONDARY", isActive: false, isCombined: true } })).id;
  id.sci1 = (await db.subject.create({ data: { schoolId: S, code: "O128", nameBn: "বিজ্ঞান ১ম", nameEn: "Old Science 1st", stage: "SECONDARY", isActive: false, paperOfId: id.sci } })).id;
  id.sci2 = (await db.subject.create({ data: { schoolId: S, code: "O129", nameBn: "বিজ্ঞান ২য়", nameEn: "Old Science 2nd", stage: "SECONDARY", isActive: false, paperOfId: id.sci } })).id;
  await db.classSubject.create({ data: { classId: id.ten, subjectId: id.math, writtenFull: 100, writtenPass: 33, sortOrder: 1 } });
  id.sec = (await db.section.create({ data: { schoolId: S, classId: id.ten, name: "A" } })).id;
  id.secB = (await db.section.create({ data: { schoolId: S, classId: id.ten, name: "B" } })).id;
  const student = async (code: string, status: "ACTIVE" | "GRADUATED") =>
    (await db.student.create({ data: { schoolId: S, studentCode: code, nameBn: code, nameEn: code, dateOfBirth: new Date("2010-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2020-01-03"), status } })).id;
  id.reg = await student("OLD-R", "ACTIVE");
  id.regE = (await db.enrollment.create({ data: { schoolId: S, studentId: id.reg, sessionId: id.session, classId: id.ten, sectionId: id.sec, roll: 1 } })).id;
  id.past = await student("OLD-P", "GRADUATED");
  await db.enrollment.create({ data: { schoolId: S, studentId: id.past, sessionId: id.prev, classId: id.ten, sectionId: id.sec, roll: 7, status: "GRADUATED" } });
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

describe("irregular candidates on the old curriculum", () => {
  it("the old curriculum's subjects are offered apart", async () => {
    const setup = (await boardSetup(sdb(), "SSC"))!;
    expect(setup.subjects.map((s) => [s.code, s.old])).toEqual([["O109", false], ["O127", true], ["O156", true]]);
    expect(subjectsFor(setup, null, "ISLAM").map((s) => s.code)).toEqual(["O109", "O127", "O156"]);
  });

  it("a candidate who sits everything on the old curriculum keeps their own list", async () => {
    const before = await exam("Test 1"); // made before the candidate: they are added to it
    const raw = {
      kind: "NOT_SAT", examYear: "2027", prevYear: "", prevRoll: "", regNo: "1234567890", regSession: "2023-24", prevGpa: "", allSubjects: "", oldList: "on",
      subjectIds: [String(id.math), String(id.career), String(id.sci)], sectionId: String(id.sec), feeAmount: "2500", note: "",
    };
    const input = CandidateInput.parse(raw);
    expect([input.allSubjects, input.subjectIds.length]).toEqual([false, 3]); // a kind that sits everything, but its own list
    expect(CandidateInput.parse({ ...raw, oldList: "" })).toMatchObject({ allSubjects: true, subjectIds: [] });
    expect(CandidateInput.safeParse({ ...raw, subjectIds: [] }).success).toBe(false); // the old curriculum needs the list
    const r = await addCandidate(sdb(), S, "SSC", id.past, input, id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    id.pastE = (await db.enrollment.findFirstOrThrow({ where: { studentId: id.past, sessionId: id.session } })).id;

    const subjects = await db.examSubject.findMany({ where: { examId: before }, orderBy: { subjectId: "asc" }, select: { subjectId: true, irregularOnly: true, writtenFull: true, writtenPass: true } });
    expect(subjects).toEqual([
      { subjectId: id.math, irregularOnly: false, writtenFull: 100, writtenPass: 33 },
      { subjectId: id.career, irregularOnly: true, writtenFull: 50, writtenPass: 17 }, // its own old split
      { subjectId: id.sci1, irregularOnly: true, writtenFull: 100, writtenPass: 33 }, // both papers, 100 written
      { subjectId: id.sci2, irregularOnly: true, writtenFull: 100, writtenPass: 33 },
    ]);
    // a new exam gets them at once
    const later = await exam("Test 2");
    expect(await db.examSubject.count({ where: { examId: later, irregularOnly: true } })).toBe(3);
    id.exam = before;
  });

  it("only the candidate sits an old subject; its sheet is only in their section", async () => {
    const es = async (subjectId: number) => (await db.examSubject.findFirstOrThrow({ where: { examId: id.exam, subjectId } })).id;
    const sheet = async (subjectId: number, sectionId = id.sec) => (await markSheet(sdb(), admin(), id.exam, sectionId, await es(subjectId)))?.students.map((s) => s.studentCode) ?? null;
    expect(await sheet(id.math)).toEqual(["OLD-R", "OLD-P"]);
    expect(await sheet(id.career)).toEqual(["OLD-P"]); // the regular student doesn't sit it
    expect(await sheet(id.sci2)).toEqual(["OLD-P"]);
    expect(await sheet(id.career, id.secB)).toBeNull(); // no candidate in section B: no sheet
    const list = (await myMarkSheets(sdb(), admin(), id.exam))!.sheets.map((s) => `${s.section}:${s.subject.code}`);
    expect(list.sort()).toEqual(["A:O109", "A:O128", "A:O129", "A:O156", "B:O109"]);
  });

  it("results: the candidate's own subjects; the regular's result knows nothing of them", async () => {
    const es = async (subjectId: number) => (await db.examSubject.findFirstOrThrow({ where: { examId: id.exam, subjectId } })).id;
    const mark = async (subjectId: number, enrollmentId: number, written: string) =>
      db.mark.create({ data: { schoolId: S, examSubjectId: await es(subjectId), enrollmentId, written, enteredById: id.admin } });
    await mark(id.math, id.regE, "80");
    await mark(id.math, id.pastE, "60");
    await mark(id.career, id.pastE, "40");
    await mark(id.sci1, id.pastE, "70");
    await mark(id.sci2, id.pastE, "65");
    const r = await processResults(sdb(), S, { sessionId: id.session, classId: id.ten, kind: "EXAM", examId: id.exam }, id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r));
    const rows = await db.result.findMany({ where: { batchId: r.batchId }, include: { enrollment: { select: { roll: true } } }, orderBy: { enrollment: { roll: "asc" } } });
    const codes = (x: (typeof rows)[number]) => (x.details as { subjects: { code: string }[] }).subjects.map((s) => s.code).sort();
    expect(rows.map((x) => [x.enrollment.roll, codes(x), x.isPassed, x.meritPosition])).toEqual([
      [1, ["O109"], true, 1],
      [901, ["O109", "O127", "O156"], true, null], // Old Science = both papers, under its parent
    ]);
  });

  it("another school can't see them", async () => {
    expect(await boardSetup(forSchool(other), "SSC").then((s) => s?.subjects.map((x) => x.code) ?? [])).toEqual([]);
  });
});
