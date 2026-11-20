// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseExamForm } from "@/server/exams/exam-schema";
import { createExam } from "@/server/exams/exams";
import { parseConfigForm } from "./config-schema";
import { configOverview, saveResultConfig } from "./config";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);


beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RCF ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `rcf-${run}@x.test` } })).id;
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
  S = await make(`rcf-${run}`);
  other = await make(`rcf2-${run}`);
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

const exam = async (name: string, classIds: number[], sessionId = id.session) => {
  const p = parseExamForm({ name, type: "OTHER", sessionId: String(sessionId), startDate: "", endDate: "", classIds: classIds.map(String) });
  if (!p.ok) throw new Error("form");
  const r = await createExam(sdb(), S, p.data, id.admin);
  if (!r.ok) throw new Error("exam");
  return r.id;
};
const cfg = (f: Record<string, string>) => {
  const r = parseConfigForm(f);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.data;
};

describe("result config", () => {
  beforeAll(async () => {
    id.half = await exam("Half-yearly", [id.six, id.seven]);
    id.annual = await exam("Annual", [id.six, id.seven, id.eight]);
    id.sixOnly = await exam("Class test", [id.six]);
    id.scale = (await db.gradeScale.findFirstOrThrow({ where: { schoolId: S, isDefault: true } })).id;
  });

  it("the overview: classes of the session's kind, their exams, no config yet", async () => {
    const o = await configOverview(sdb(), id.session);
    const six = o?.classes.find((c) => c.id === id.six);
    expect([six?.exams.map((e) => e.name), six?.config, six?.processed]).toEqual([["Half-yearly", "Annual", "Class test"], null, false]);
    expect(o?.classes.find((c) => c.id === id.eight)?.exams.map((e) => e.name)).toEqual(["Annual"]);
    expect(o?.classes.some((c) => c.level === "HIGHER_SECONDARY")).toBe(false);
    expect(await configOverview(forSchool(other), id.session)).toBeNull();
  });

  it("weighted for Six, also for Seven and Eight: Eight is skipped (no half-yearly there)", async () => {
    const r = await saveResultConfig(sdb(), S, id.session, id.six, [id.seven, id.eight], cfg({ method: "WEIGHTED", gradeScaleId: String(id.scale), [`weight:${id.half}`]: "30", [`weight:${id.annual}`]: "70" }), id.admin);
    expect(r).toEqual({ ok: true, saved: [id.six, id.seven], skipped: [id.eight], reprocess: [] });
    const o = await configOverview(sdb(), id.session);
    expect(o?.classes.find((c) => c.id === id.seven)?.config).toMatchObject({ method: "WEIGHTED", finalExamId: null, weights: [{ examId: id.half, weight: 30 }, { examId: id.annual, weight: 70 }] });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "ResultConfig" } });
    expect(log.after).toEqual({ method: "WEIGHTED", exams: "Half-yearly 30% + Annual 70%", scale: "Bangladesh 5.00" });
  });

  it("switching to annual only drops the weights; an exam not of this class is refused", async () => {
    expect(await saveResultConfig(sdb(), S, id.session, id.eight, [], cfg({ method: "FINAL_ONLY", finalExamId: String(id.sixOnly), gradeScaleId: String(id.scale) }), id.admin)).toEqual({ ok: false, errors: { finalExamId: "examNotForClass" } });
    expect(await saveResultConfig(sdb(), S, id.session, id.six, [], cfg({ method: "FINAL_ONLY", finalExamId: String(id.annual), gradeScaleId: String(id.scale) }), id.admin)).toMatchObject({ ok: true, saved: [id.six] });
    const six = (await configOverview(sdb(), id.session))?.classes.find((c) => c.id === id.six);
    expect([six?.config?.method, six?.config?.finalExamId, six?.config?.weights]).toEqual(["FINAL_ONLY", id.annual, []]);
  });

  it("another school's grade scale isn't accepted; a processed class says it needs processing again", async () => {
    const otherScale = (await db.gradeScale.findFirstOrThrow({ where: { schoolId: other } })).id;
    expect(await saveResultConfig(sdb(), S, id.session, id.six, [], cfg({ method: "FINAL_ONLY", finalExamId: String(id.annual), gradeScaleId: String(otherScale) }), id.admin)).toEqual({ ok: false, errors: { gradeScaleId: "scale" } });
    await db.resultBatch.create({ data: { schoolId: S, sessionId: id.session, classId: id.six, kind: "FINAL" } });
    expect(await saveResultConfig(sdb(), S, id.session, id.six, [], cfg({ method: "FINAL_ONLY", finalExamId: String(id.annual), gradeScaleId: String(id.scale) }), id.admin)).toMatchObject({ ok: true, reprocess: [id.six] });
  });
});
