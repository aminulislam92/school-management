// npm run test:db — emptying a test school of its staff and subjects (npm run demo:clear-setup):
// the admin stays and gets what the others did, the subjects go with their exams, another school
// is untouched.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { clearSetup, countSetupData } from "./clear-setup";

const run = Date.now().toString(36);
let actor: number;
let planId: number;
const S: number[] = [];
const id: Record<string, number> = {};

const make = async (code: string) => {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "সেটআপ", nameEn: "Setup", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  const schoolId = r.schoolId;
  S.push(schoolId); // cleaned up afterwards even if the rest of the setup fails
  const six = await db.schoolClass.findFirstOrThrow({ where: { schoolId, order: 9 } });
  const section = await db.section.create({ data: { schoolId, classId: six.id, name: "A" } });
  const session = await db.academicSession.findFirstOrThrow({ where: { schoolId } }); // createSchool makes this year's
  const admin = (await db.user.findFirstOrThrow({ where: { schoolId, roles: { some: { role: "ADMIN" } } } })).id;
  const teacher = await db.user.create({ data: { schoolId, email: `t-${code}@x.test`, roles: { create: [{ role: "TEACHER" }] }, staff: { create: { schoolId, nameEn: "Teacher", designation: "Teacher", phone: `0171${code.length}${run.slice(-5)}` } } }, include: { staff: true } });
  const bangla = await db.subject.create({ data: { schoolId, code: "101", nameBn: "বাংলা", nameEn: "Bangla" } });
  await db.subject.create({ data: { schoolId, code: "101-1", nameBn: "বাংলা ১ম", nameEn: "Bangla 1", paperOfId: bangla.id } });
  await db.classSubject.create({ data: { classId: six.id, subjectId: bangla.id, writtenFull: 100, writtenPass: 33 } });
  await db.teacherSubjectAssignment.create({ data: { sessionId: session.id, sectionId: section.id, subjectId: bangla.id, staffId: teacher.staff!.id } });
  const exam = await db.exam.create({ data: { schoolId, sessionId: session.id, name: "Half", type: "HALF_YEARLY", classes: { create: [{ classId: six.id }] } } });
  await db.examSubject.create({ data: { examId: exam.id, classId: six.id, subjectId: bangla.id, writtenFull: 100, writtenPass: 33 } });
  await db.notice.create({ data: { schoolId, title: "N", body: "B", createdById: teacher.id } });
  return { schoolId, admin, teacher: teacher.id };
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `CS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 50, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `cs-${run}@x.test` } })).id;
  const a = await make(`cs-${run}`);
  const b = await make(`cs2-${run}`);
  Object.assign(id, { admin: a.admin, teacher: a.teacher, otherTeacher: b.teacher });
}, 60_000);

afterAll(async () => {
  for (const schoolId of S) {
    const where = { schoolId };
    await clearSetup(db, schoolId, { staff: true, subjects: true });
    await db.notice.deleteMany({ where });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.section.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.userRole.deleteMany({ where: { user: where } });
    await db.staff.deleteMany({ where });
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
}, 120_000);

describe("emptying a test school of its staff and subjects", () => {
  it("counts first, then removes them; the admin stays and keeps what the teacher did", async () => {
    const before = await countSetupData(db, S[0], { staff: true, subjects: true });
    expect(before).toMatchObject({ staff: 1, staffLogins: 1, staffKept: 1, subjects: 2, classSubjects: 1, exams: 1 });
    expect(await clearSetup(db, S[0], { staff: true, subjects: true })).toEqual(before);
    expect(await db.user.findUnique({ where: { id: id.teacher } })).toBeNull();
    expect(await db.user.findUnique({ where: { id: id.admin } })).not.toBeNull();
    expect(await db.staff.count({ where: { schoolId: S[0] } })).toBe(1);
    expect((await db.notice.findFirstOrThrow({ where: { schoolId: S[0] } })).createdById).toBe(id.admin);
    expect(await db.subject.count({ where: { schoolId: S[0] } })).toBe(0);
    expect(await db.exam.count({ where: { schoolId: S[0] } })).toBe(0);
    expect(await db.schoolClass.count({ where: { schoolId: S[0] } })).toBeGreaterThan(0);
  });

  it("another school is untouched", async () => {
    expect(await countSetupData(db, S[1], { staff: true, subjects: true })).toMatchObject({ staff: 1, subjects: 2, exams: 1 });
    expect(await db.user.findUnique({ where: { id: id.otherTeacher } })).not.toBeNull();
  });
});
