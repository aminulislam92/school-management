// npm run test:db — T7.3: who can see and change what, across the whole app. Two schools; in
// school A a teacher of one section and subject, the class teacher of that section, two families
// (one child in each section) and a student login. Each one tries what they must not do:
// another school's ids, another section, another family's child, fees a student may not see.
// Everything here must be refused or come back empty. (Each module's own tests check the details;
// this file is the one place that tries the walls from the outside.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { mayTake } from "@/server/attendance/attendance";
import { markSheet, saveMarks } from "@/server/exams/marks";
import { decideRequest, grantExtension, requestExtension, revokeExtension } from "@/server/exams/marks-time";
import { collectPayment } from "@/server/fees/payments";
import { receiptData } from "@/server/fees/receipts";
import { portalOwnsPayment } from "@/server/portal/fees";
import { visibleResultOwner } from "@/server/portal/results";
import { marksheetData } from "@/server/results/marksheet";
import { batchDetail, saveRemark } from "@/server/results/review";
import { deleteScale, getScale, saveScale } from "@/server/results/scales";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";

const run = Date.now().toString(36);
const NOW = new Date();
const TODAY = NOW.toISOString().slice(0, 10);
let planId: number;
let actor: number;
const A: Record<string, number> = {}; // school A's ids
const B: Record<string, number> = {}; // school B's ids
const as = (id: number, ...roles: Role[]) => ({ id, roles });
const sdbA = () => forSchool(A.school);

async function school(code: string, ids: Record<string, number>) {
  const r = await createSchool(
    NewSchoolInput.parse({
      code, nameBn: "নিরাপত্তা", nameEn: "Walls", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  const S = r.schoolId;
  ids.school = S;
  ids.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  ids.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  ids.secA = (await db.section.create({ data: { schoolId: S, classId: ids.six, name: "A" } })).id;
  ids.secB = (await db.section.create({ data: { schoolId: S, classId: ids.six, name: "B" } })).id;
  ids.subject = (await db.subject.create({ data: { schoolId: S, code: "101", nameBn: "বাংলা", nameEn: "Bangla" } })).id;
  await db.classSubject.create({ data: { classId: ids.six, subjectId: ids.subject, type: "COMPULSORY", writtenFull: 100, writtenPass: 33 } });
  ids.exam = (await db.exam.create({ data: { schoolId: S, sessionId: ids.session, name: "অর্ধবার্ষিক", type: "HALF_YEARLY" } })).id;
  await db.examClass.create({ data: { examId: ids.exam, classId: ids.six } });
  ids.examSubject = (await db.examSubject.create({ data: { examId: ids.exam, classId: ids.six, subjectId: ids.subject, writtenFull: 100, writtenPass: 33 } })).id;
  ids.admin = (await db.user.create({ data: { schoolId: S, email: `adm-${code}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  ids.scale = (await db.gradeScale.findFirstOrThrow({ where: { schoolId: S } })).id;

  // a teacher of section A's Bangla; the class teacher of section A
  const staff = async (key: string, role: Role, phone: string) => {
    const user = (await db.user.create({ data: { schoolId: S, phone, roles: { create: [{ role }] } } })).id;
    const st = (await db.staff.create({ data: { schoolId: S, userId: user, nameEn: key, designation: "Teacher", phone } })).id;
    ids[`${key}User`] = user;
    ids[key] = st;
    return st;
  };
  await db.teacherSubjectAssignment.create({ data: { sessionId: ids.session, sectionId: ids.secA, subjectId: ids.subject, staffId: await staff("teacher", "TEACHER", "01811000001") } });
  await db.classTeacherAssignment.create({ data: { sessionId: ids.session, sectionId: ids.secA, staffId: await staff("classTeacher", "CLASS_TEACHER", "01811000002") } });

  // two families: a child in section A (with the child's own login) and a child in section B
  const family = async (n: number, sectionId: number, studentLogin: boolean) => {
    const g = (await db.user.create({ data: { schoolId: S, phone: `0171100000${n}`, roles: { create: [{ role: "GUARDIAN" }] } } })).id;
    const guardian = (await db.guardian.create({ data: { schoolId: S, name: `অভিভাবক ${n}`, phone: `0171100000${n}`, userId: g } })).id;
    const su = studentLogin ? (await db.user.create({ data: { schoolId: S, username: `${code}-s${n}`, roles: { create: [{ role: "STUDENT" }] } } })).id : undefined;
    const s = (await db.student.create({ data: { schoolId: S, studentCode: `${code}-${n}`, nameBn: `শিক্ষার্থী ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), userId: su } })).id;
    await db.studentGuardian.create({ data: { studentId: s, guardianId: guardian, relation: "FATHER", isPrimary: true } });
    const e = (await db.enrollment.create({ data: { schoolId: S, studentId: s, sessionId: ids.session, classId: ids.six, sectionId, roll: n } })).id;
    Object.assign(ids, { [`guardian${n}`]: g, [`student${n}`]: s, [`enrol${n}`]: e, ...(su ? { [`studentUser${n}`]: su } : {}) });
    ids[`payment${n}`] = (await db.payment.create({ data: { schoolId: S, receiptNo: `R-${n}`, enrollmentId: e, amount: "500", method: "CASH", paidAt: NOW, collectedById: ids.admin } })).id;
  };
  await family(1, ids.secA, true);
  await family(2, ids.secB, false);

  // a published result for both children
  ids.batch = (await db.resultBatch.create({ data: { schoolId: S, sessionId: ids.session, classId: ids.six, kind: "EXAM", examId: ids.exam, status: "PUBLISHED", processedAt: NOW, publishedAt: new Date(NOW.getTime() - 60_000) } })).id;
  const details = { graded: true, uncapped: 4, fullMarks: 100, sectionPosition: 1, subjects: [] };
  for (const n of [1, 2]) {
    ids[`result${n}`] = (await db.result.create({ data: { schoolId: S, batchId: ids.batch, enrollmentId: ids[`enrol${n}`], totalMarks: "70", gpa: "4", letterGrade: "A", isPassed: true, meritPosition: n, details } })).id;
  }
  // an extension and a request in this school (for the other school to try to touch)
  ids.extension = (await db.marksExtension.create({ data: { schoolId: S, examId: ids.exam, staffId: ids.teacher, until: new Date(NOW.getTime() + 86_400_000), reason: "অসুস্থ ছিলেন", createdById: ids.admin } })).id;
  ids.request = (await db.marksExtensionRequest.create({ data: { schoolId: S, examId: ids.exam, staffId: ids.teacher, reason: "খাতা দেরিতে" } })).id;
}

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SEC ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sec-${run}@x.test` } })).id;
  await school(`seca-${run}`, A);
  await school(`secb-${run}`, B);
}, 120_000);

afterAll(async () => {
  for (const ids of [A, B]) {
    const S = ids.school;
    if (!S) continue;
    const where = { schoolId: S };
    await db.resultRemark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.marksExtensionRequest.deleteMany({ where });
    await db.marksExtension.deleteMany({ where });
    await db.mark.deleteMany({ where });
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.attendance.deleteMany({ where });
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.student.deleteMany({ where });
    await db.guardian.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.teacherSubjectAssignment.deleteMany({ where: { section: where } });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.section.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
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
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("school A's admin, with school B's ids", () => {
  const admin = () => as(A.admin, "ADMIN");

  it("results: B's batch, B's marksheet, a remark on B's result — not found", async () => {
    expect(await batchDetail(sdbA(), admin(), B.batch)).toBeNull();
    expect(await marksheetData(sdbA(), admin(), { resultId: B.result1 }, NOW)).toBeNull();
    expect(await marksheetData(sdbA(), admin(), { batchId: B.batch }, NOW)).toBeNull();
    expect(await saveRemark(sdbA(), A.school, admin(), { batchId: B.batch, enrollmentId: B.enrol1, text: "ভালো" })).toEqual({ ok: false, error: "notFound" });
    expect(await db.resultRemark.count({ where: { batchId: B.batch } })).toBe(0);
  });

  it("fees: B's receipt isn't found; money can't be taken for B's student", async () => {
    expect(await receiptData(sdbA(), B.payment1)).toBeNull();
    const r = await collectPayment(sdbA(), A.school, { enrollmentId: B.enrol1, invoiceIds: [1], amount: "100", method: "CASH", trxId: "", paidOn: TODAY }, A.admin, TODAY);
    expect(r).toMatchObject({ ok: false, error: "student" });
  });

  it("grade scales: B's scale can't be read, changed or deleted", async () => {
    expect(await getScale(sdbA(), B.scale)).toBeNull();
    expect(await saveScale(sdbA(), A.school, B.scale, { name: "নতুন", level: null, isDefault: false, commentOnly: true, bands: [] }, A.admin)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await deleteScale(sdbA(), A.school, B.scale, A.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await db.gradeScale.count({ where: { id: B.scale } })).toBe(1);
  });

  it("marks: B's exam sheet, B's extensions and requests — refused, nothing changed", async () => {
    expect(await markSheet(sdbA(), admin(), B.exam, B.secA, B.examSubject)).toBeNull();
    expect(await grantExtension(sdbA(), A.school, B.exam, { staffId: B.teacher, sheet: null, until: new Date(NOW.getTime() + 86_400_000), reason: "চেষ্টা" }, A.admin)).toMatchObject({ ok: false });
    expect(await revokeExtension(sdbA(), A.school, A.exam, B.extension, A.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await decideRequest(sdbA(), A.school, B.exam, B.request, { approve: true, until: new Date(NOW.getTime() + 86_400_000) }, A.admin)).toEqual({ ok: false, error: "notFound" });
    expect(await db.marksExtension.count({ where: { schoolId: B.school } })).toBe(1);
    expect((await db.marksExtensionRequest.findUniqueOrThrow({ where: { id: B.request } })).status).toBe("PENDING");
  });

  it("portal: B's result is nobody's here", async () => {
    expect(await visibleResultOwner(sdbA(), [B.student1], B.result1, NOW)).toBeNull();
  });
});

describe("a teacher of section A's Bangla", () => {
  const teacher = () => as(A.teacherUser, "TEACHER");

  it("takes attendance in section A only", async () => {
    expect(await mayTake(sdbA(), teacher(), A.secA, TODAY)).not.toBeNull();
    expect(await mayTake(sdbA(), teacher(), A.secB, TODAY)).toBeNull();
  });

  it("can't open or save section B's marks, nor ask for an extension there", async () => {
    expect(await markSheet(sdbA(), teacher(), A.exam, A.secA, A.examSubject)).not.toBeNull();
    expect(await markSheet(sdbA(), teacher(), A.exam, A.secB, A.examSubject)).toBeNull();
    const r = await saveMarks(sdbA(), A.school, teacher(), { examId: A.exam, sectionId: A.secB, examSubjectId: A.examSubject, rows: { [A.enrol2]: { written: "90", absent: false } } });
    expect(r).toEqual({ ok: false, error: "notAllowed" });
    expect(await db.mark.count({ where: { enrollmentId: A.enrol2 } })).toBe(0);
    expect(await requestExtension(sdbA(), A.school, teacher(), A.exam, { sectionId: A.secB, examSubjectId: A.examSubject }, { all: false, reason: "চেষ্টা" })).toEqual({ ok: false, error: "notAllowed" });
  });

  it("sees no result to review (not a class teacher)", async () => {
    expect(await batchDetail(sdbA(), teacher(), A.batch)).toBeNull();
  });
});

describe("the class teacher of section A", () => {
  const ct = () => as(A.classTeacherUser, "CLASS_TEACHER");

  it("sees only section A's students in a result", async () => {
    const d = await batchDetail(sdbA(), ct(), A.batch);
    expect(d?.results.map((r) => r.enrollment.id)).toEqual([A.enrol1]);
    expect(d?.sections.map((s) => s.id)).toEqual([A.secA]);
  });

  it("can't open section B's marksheet or write a remark there", async () => {
    expect(await marksheetData(sdbA(), ct(), { resultId: A.result1 }, NOW)).not.toBeNull();
    expect(await marksheetData(sdbA(), ct(), { resultId: A.result2 }, NOW)).toBeNull();
    expect(await saveRemark(sdbA(), A.school, ct(), { batchId: A.batch, enrollmentId: A.enrol2, text: "চেষ্টা" })).toEqual({ ok: false, error: "notFound" });
    expect(await db.resultRemark.count({ where: { enrollmentId: A.enrol2 } })).toBe(0);
  });

  it("takes attendance in section A only", async () => {
    expect(await mayTake(sdbA(), ct(), A.secB, TODAY)).toBeNull();
  });
});

describe("a guardian, and a student", () => {
  const guardian1 = () => as(A.guardian1, "GUARDIAN");

  it("a guardian: their own child's result and receipt, never the other family's", async () => {
    expect(await visibleResultOwner(sdbA(), [A.student1], A.result1, NOW)).toBe(A.student1);
    expect(await visibleResultOwner(sdbA(), [A.student1], A.result2, NOW)).toBeNull();
    expect(await portalOwnsPayment(sdbA(), guardian1(), A.payment1)).toBe(true);
    expect(await portalOwnsPayment(sdbA(), guardian1(), A.payment2)).toBe(false);
    expect(await portalOwnsPayment(sdbA(), guardian1(), B.payment1)).toBe(false);
  });

  it("a result not yet visible (scheduled) stays hidden even from its own family", async () => {
    await db.resultBatch.update({ where: { id: A.batch }, data: { publishedAt: new Date(NOW.getTime() + 3_600_000) } });
    try {
      expect(await visibleResultOwner(sdbA(), [A.student1], A.result1, NOW)).toBeNull();
    } finally {
      await db.resultBatch.update({ where: { id: A.batch }, data: { publishedAt: new Date(NOW.getTime() - 60_000) } });
    }
  });

  it("a student: their own receipt only while the school lets students see fees", async () => {
    const student = as(A.studentUser1, "STUDENT");
    await db.schoolSetting.update({ where: { schoolId: A.school }, data: { studentCanSeeFees: false } });
    expect(await portalOwnsPayment(sdbA(), student, A.payment1)).toBe(false);
    await db.schoolSetting.update({ where: { schoolId: A.school }, data: { studentCanSeeFees: true } });
    expect(await portalOwnsPayment(sdbA(), student, A.payment1)).toBe(true);
    expect(await portalOwnsPayment(sdbA(), student, A.payment2)).toBe(false);
  });
});
