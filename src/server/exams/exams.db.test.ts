// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm, parseSubjectGrid, type ExamValues } from "./exam-schema";
import { createExam, deleteExam, getExam, listExams, resetExamSubjects, saveExamSubjects, updateExam } from "./exams";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);


beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `EXM ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `exm-${run}@x.test` } })).id;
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
  S = await make(`exm-${run}`);
  other = await make(`exm2-${run}`);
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

const form = (over: Partial<ExamValues> = {}) => {
  const r = parseExamForm({ name: "অর্ধবার্ষিক ২০২৬", type: "HALF_YEARLY", sessionId: String(id.session), startDate: "2026-06-01", endDate: "2026-06-15", classIds: [String(id.six), String(id.seven)], ...over });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};
const grid = async (examId: number, classId: number) =>
  (await getExam(sdb(), examId))!.subjects.filter((s) => s.classId === classId).map((s) => `${s.subject.nameEn}:${s.writtenFull}/${s.writtenPass}+${s.mcqFull}/${s.mcqPass}`);
const subjectId = async (examId: number, classId: number, name: string) => (await getExam(sdb(), examId))!.subjects.find((s) => s.classId === classId && s.subject.nameEn === name)!.id;

describe("exams", () => {
  it("making an exam copies each class's subjects and marks split from academic setup", async () => {
    const r = await createExam(sdb(), S, form(), id.admin);
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    id.exam = r.id;
    expect(await grid(id.exam, id.six)).toEqual(["Bangla:70/23+30/10", "Math:70/23+30/10"]);
    expect(await grid(id.exam, id.seven)).toEqual(["Bangla:100/33+0/0"]);
    const list = await listExams(sdb(), id.session);
    expect(list.map((e) => [e.name, e.classes.length, e.subjects, e.startDate])).toEqual([["অর্ধবার্ষিক ২০২৬", 2, 3, "2026-06-01"]]);
    expect((await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Exam", action: "CREATE" } })).entityId).toBe(String(id.exam));
  });

  it("refuses classes of another session type or another school, and a session that isn't this school's", async () => {
    const eleven = (await db.schoolClass.findFirst({ where: { schoolId: S, level: "HIGHER_SECONDARY" } }))?.id;
    if (eleven) expect(await createExam(sdb(), S, form({ classIds: [String(eleven)] }), id.admin)).toEqual({ ok: false, errors: { classIds: "classes" } });
    const otherClass = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: other } })).id;
    expect(await createExam(sdb(), S, form({ classIds: [String(otherClass)] }), id.admin)).toEqual({ ok: false, errors: { classIds: "classes" } });
    expect(await createExam(forSchool(other), other, form({ classIds: [String(otherClass)] }), id.admin)).toEqual({ ok: false, errors: { sessionId: "session" } });
  });

  it("this exam's split can differ from setup; full marks can't drop below a mark already entered", async () => {
    const bangla = await subjectId(id.exam, id.six, "Bangla");
    const math = await subjectId(id.exam, id.six, "Math");
    const g = parseSubjectGrid({ [`${bangla}:writtenFull`]: "50", [`${bangla}:examDate`]: "2026-06-02", [`${math}:writtenFull`]: "70", [`${math}:mcqFull`]: "30" }, [bangla, math]);
    if (!g.ok) throw new Error("grid");
    expect(await saveExamSubjects(sdb(), S, id.exam, id.six, g.rows, id.admin)).toEqual({ ok: true, changed: 1 });
    expect(await grid(id.exam, id.six)).toEqual(["Bangla:50/17+0/0", "Math:70/23+30/10"]);
    // academic setup is untouched
    expect((await db.classSubject.findFirstOrThrow({ where: { classId: id.six, subjectId: id.bangla } })).writtenFull).toBe(70);
    // a mark of 45 in Bangla: full can't go to 40
    await db.mark.create({ data: { schoolId: S, examSubjectId: bangla, enrollmentId: id.e1, written: "45", enteredById: id.admin } });
    const low = parseSubjectGrid({ [`${bangla}:writtenFull`]: "40", [`${math}:writtenFull`]: "70", [`${math}:mcqFull`]: "30" }, [bangla, math]);
    if (!low.ok) throw new Error("grid");
    expect(await saveExamSubjects(sdb(), S, id.exam, id.six, low.rows, id.admin)).toEqual({ ok: false, errors: { [bangla]: "belowEntered" } });
    // someone else's exam subject id
    expect(await saveExamSubjects(sdb(), S, id.exam, id.seven, low.rows, id.admin)).toEqual({ ok: false, errors: { 0: "changed" } });
  });

  it("back to setup: only subjects without marks; missing ones are added", async () => {
    await db.classSubject.create({ data: { classId: id.six, subjectId: id.science, writtenFull: 100, writtenPass: 33, sortOrder: 3 } });
    const math = await subjectId(id.exam, id.six, "Math");
    await db.examSubject.update({ where: { id: math }, data: { writtenFull: 60 } });
    expect(await resetExamSubjects(sdb(), S, id.exam, id.six, id.admin)).toEqual({ ok: true, updated: 1, added: 1 });
    expect(await grid(id.exam, id.six)).toEqual(["Bangla:50/17+0/0", "Math:70/23+30/10", "Science:100/33+0/0"]);
  });

  it("editing: rename, add a class (subjects copied), a class with marks can't be taken out, the session is fixed", async () => {
    expect(await updateExam(sdb(), S, id.exam, form({ name: "অর্ধবার্ষিক পরীক্ষা ২০২৬", classIds: [String(id.six), String(id.eight)] }), id.admin)).toEqual({ ok: true, id: id.exam });
    const e = await getExam(sdb(), id.exam);
    expect([e?.name, e?.classes.map((c) => c.id)]).toEqual(["অর্ধবার্ষিক পরীক্ষা ২০২৬", [id.six, id.eight]]);
    expect(await updateExam(sdb(), S, id.exam, form({ classIds: [String(id.eight)] }), id.admin)).toEqual({ ok: false, errors: { classIds: "classHasMarks" } });
    expect(await updateExam(sdb(), S, id.exam, form({ sessionId: String(id.college) }), id.admin)).toEqual({ ok: false, errors: { sessionId: "sessionFixed" } });
  });

  it("deleting: only an exam with no marks", async () => {
    expect(await deleteExam(sdb(), S, id.exam, id.admin)).toEqual({ ok: false, errors: { form: "inUse" } });
    const r = await createExam(sdb(), S, form({ name: "শ্রেণি পরীক্ষা ১", type: "CLASS_TEST" }), id.admin);
    if (!r.ok) throw new Error("setup");
    expect(await deleteExam(forSchool(other), other, r.id, id.admin)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await deleteExam(sdb(), S, r.id, id.admin)).toEqual({ ok: true, id: r.id });
    expect(await db.examSubject.count({ where: { examId: r.id } })).toBe(0);
  });
});
