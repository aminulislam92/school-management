// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { hashPassword } from "@/server/auth/password";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { AdmissionInput, admitStudent } from "./admission";
import { checkEnrollment } from "./enrollment-check";
import { issueTc, undoTc } from "./leaving";
import { leftThisSession } from "@/server/attendance/streaks";
import { TcInput } from "./leaving-schema";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();
const NOW = new Date(`${year}-06-15T06:00:00Z`);

async function admit(nameEn: string, roll: number, sectionId = id.sixA) {
  const r = await admitStudent(
    sdb(), S,
    AdmissionInput.parse({
      student: { nameBn: "শিক্ষার্থী", nameEn, dateOfBirth: "2014-03-15", gender: "MALE", religion: "ISLAM", bloodGroup: "", birthRegNo: "", presentAddress: "", permanentAddress: "", sameAddress: false, previousSchool: "", admissionDate: `${year}-01-05` },
      guardians: [{ relation: "FATHER", name: "অভিভাবক", phone: "01711111111", nid: "", occupation: "", isPrimary: true }],
      enrollment: { sessionId: String(id.session), sectionId: String(sectionId), roll: String(roll), groupId: "", electiveSubjectIds: [], optionalSubjectId: "" },
    }),
    actor,
    { acceptWarnings: true, now: NOW },
  );
  if (!r.ok) throw new Error(`admit ${nameEn}: ${JSON.stringify(r)}`);
  return r.studentId;
}
const tc = (studentId: number, leftOn: string, reason = "অন্য স্কুলে ভর্তি", schoolId = S) => issueTc(forSchool(schoolId), schoolId, studentId, TcInput.parse({ leftOn, reason }), actor, NOW);
const state = async (studentId: number) => {
  const s = await db.student.findUniqueOrThrow({ where: { id: studentId }, include: { enrollments: true } });
  return [s.status, s.leftAt?.toISOString().slice(0, 10) ?? null, s.leftReason, s.enrollments.map((e) => e.status)];
};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `TC ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 3, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `tc-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "টিসি স্কুল", nameEn: "TC School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
      new Date(`${year}-01-01T00:00:00Z`),
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`tc-${run}`);
  other = await make(`tc2-${run}`);
  id.session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  const six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: six, name: "A", capacity: 2 } })).id;
  id.sixB = (await db.section.create({ data: { schoolId: S, classId: six, name: "B" } })).id;
  id.rahim = await admit("Rahim", 1);
  id.karim = await admit("Karim", 2);
  // Rahim has a login (students of every class may log in at this school).
  await db.schoolSetting.update({ where: { schoolId: S }, data: { studentLoginFromOrder: 1 } });
  id.rahimUser = (await db.user.create({ data: { schoolId: S, username: `${year}-0001`, passwordHash: await hashPassword("Student@123"), roles: { create: { role: "STUDENT" } } } })).id;
  await db.student.update({ where: { id: id.rahim }, data: { userId: id.rahimUser } });
}, 120_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.certificate.deleteMany({ where }); // T13.3: a TC writes its certificate
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.guardian.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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
});

const login = () => authenticate({ schoolId: S, identifier: `${year}-0001`, password: "Student@123" });

describe("TC", () => {
  it("checks the date: not in the future, not before admission", async () => {
    expect(await tc(id.rahim, `${year}-06-16`)).toEqual({ ok: false, errors: { leftOn: "future" } });
    expect(await tc(id.rahim, `${year}-01-04`)).toEqual({ ok: false, errors: { leftOn: "beforeAdmission" } });
    expect(TcInput.safeParse({ leftOn: `${year}-06-01`, reason: "" }).success).toBe(false);
  });

  it("the student can log in before the TC", async () => {
    expect(await login()).toMatchObject({ ok: true });
  });

  it("marks the student and this year's enrollment LEFT, logs out, and keeps everything", async () => {
    const ver = (await db.user.findUniqueOrThrow({ where: { id: id.rahimUser } })).sessionVersion;
    const r = await tc(id.rahim, `${year}-06-10`);
    expect(r).toMatchObject({ ok: true });
    expect(await state(id.rahim)).toEqual(["LEFT", `${year}-06-10`, "অন্য স্কুলে ভর্তি", ["LEFT"]]);
    // T13.3: the transfer certificate, in the register, with what it will print
    const cert = await db.certificate.findUniqueOrThrow({ where: { id: r.ok ? r.certificateId! : 0 } });
    expect([cert.kind, cert.studentId, cert.status, cert.number]).toEqual(["TC", id.rahim, "ISSUED", `TC/${NOW.getUTCFullYear()}/0001`]);
    expect(cert.data).toMatchObject({ nameEn: "Rahim", leftOn: `${year}-06-10`, reason: "অন্য স্কুলে ভর্তি", section: "A", roll: 1, conduct: null, duesCleared: true });
    expect((await db.user.findUniqueOrThrow({ where: { id: id.rahimUser } })).sessionVersion).toBe(ver + 1); // phones logged out
    expect(await login()).toEqual({ ok: false, reason: "studentLoginOff" });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC", entityId: String(id.rahim) } });
    expect(log.after).toEqual({ status: "LEFT", kind: "TC", leftOn: `${year}-06-10`, reason: "অন্য স্কুলে ভর্তি", class: "Class Six", section: "A" });
    expect(await tc(id.rahim, `${year}-06-10`)).toEqual({ ok: false, errors: { form: "notActive" } }); // not twice
  });

  it("frees the seat (the section counts studying students only), but not the roll", async () => {
    const free = await checkEnrollment(sdb(), { sessionId: id.session, sectionId: id.sixA, roll: 3, groupId: null, electiveSubjectIds: [], optionalSubjectId: null });
    expect(free.ok).toBe(true);
    const sameRoll = await checkEnrollment(sdb(), { sessionId: id.session, sectionId: id.sixA, roll: 1, groupId: null, electiveSubjectIds: [], optionalSubjectId: null });
    expect(sameRoll).toEqual({ ok: false, field: "enrollment.roll", code: "rollTaken" });
  });

  it("another school can't give or undo a TC for this student", async () => {
    expect(await tc(id.karim, `${year}-06-10`, "x x", other)).toEqual({ ok: false, errors: { form: "notFound" } });
    expect(await undoTc(forSchool(other), other, id.rahim, actor, NOW)).toEqual({ ok: false, errors: { form: "notFound" } });
  });

  it("undo: refused while the seat is taken; afterwards studying again, in the same section and roll, and can log in", async () => {
    id.jamal = await admit("Jamal", 3); // takes the free seat: section A is full again (2/2)
    expect(await undoTc(sdb(), S, id.rahim, actor, NOW)).toEqual({ ok: false, errors: { form: "sectionFull:2" } });
    await db.section.update({ where: { id: id.sixA }, data: { capacity: 3 } });
    await db.plan.update({ where: { id: planId }, data: { maxStudents: 2 } });
    expect(await undoTc(sdb(), S, id.rahim, actor, NOW)).toEqual({ ok: false, errors: { form: "planLimit:2" } }); // plan full: 2 studying already
    await db.plan.update({ where: { id: planId }, data: { maxStudents: 10 } });
    expect(await undoTc(sdb(), S, id.rahim, actor, NOW)).toEqual({ ok: true });
    expect(await state(id.rahim)).toEqual(["ACTIVE", null, null, ["ACTIVE"]]);
    // T13.3: its certificate is cancelled, not deleted
    expect(await db.certificate.findFirstOrThrow({ where: { studentId: id.rahim, kind: "TC" }, select: { status: true, cancelReason: true } })).toEqual({ status: "CANCELLED", cancelReason: "টিসি ফিরিয়ে নেওয়া হয়েছে (আবার পড়ছে)" });
    expect(await login()).toMatchObject({ ok: true });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC_UNDO", entityId: String(id.rahim) } });
    expect(log.before).toEqual({ status: "LEFT", kind: "TC", leftOn: `${year}-06-10`, reason: "অন্য স্কুলে ভর্তি" });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.rahim } })).leftKind).toBeNull();
    expect(await undoTc(sdb(), S, id.rahim, actor, NOW)).toEqual({ ok: false, errors: { form: "notLeft" } });
  });

  it("how they left (T5.8a): a dropout is kept apart; TC when not said", async () => {
    expect(TcInput.safeParse({ kind: "EXPELLED", leftOn: `${year}-06-01`, reason: "কারণ" }).success).toBe(false);
    const before = await leftThisSession(sdb());
    const r = await issueTc(sdb(), S, id.jamal, TcInput.parse({ kind: "DROPOUT", leftOn: `${year}-06-12`, reason: "পড়া ছেড়ে কাজে" }), actor, NOW);
    expect(r).toEqual({ ok: true });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.jamal } })).leftKind).toBe("DROPOUT");
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "TC", entityId: String(id.jamal) } });
    expect(log.after).toMatchObject({ kind: "DROPOUT" });
    expect(await leftThisSession(sdb())).toEqual({ ...before, DROPOUT: before.DROPOUT + 1 });
    expect(await db.certificate.count({ where: { studentId: id.jamal } })).toBe(0); // a dropout gets no certificate
  });
});
