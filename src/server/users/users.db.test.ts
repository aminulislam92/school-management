// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { hashPassword } from "@/server/auth/password";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { adminResetPassword, listUsers, parseUserFilter, setUserActive } from "./users";

const run = Date.now().toString(36);
let S: number;
let other: number;
let superUser: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const year = new Date().getFullYear();
const ids = async (params: Record<string, string>) => (await listUsers(sdb(), parseUserFilter(params))).rows.map((u) => u.id);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `Users ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  superUser = (await db.user.create({ data: { email: `users-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ইউজার স্কুল", nameEn: "Users School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "",
        district: "", upazila: "", planId: String(planId), trialDays: "30", adminNameEn: "Head", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      superUser,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`users-${run}`);
  other = await make(`users2-${run}`);
  id.admin = (await db.user.findFirstOrThrow({ where: { schoolId: S, roles: { some: { role: "ADMIN" } } } })).id;
  const pw = await hashPassword("Old@12345");
  id.teacher = (await db.user.create({ data: { schoolId: S, phone: "01711000001", passwordHash: pw, roles: { create: { role: "TEACHER" } }, staff: { create: { schoolId: S, nameEn: "Rahima Khatun", nameBn: "রহিমা খাতুন", designation: "Teacher", phone: "01711000001" } } } })).id;
  const student = await db.student.create({ data: { schoolId: S, studentCode: `${year}-0001`, nameBn: "রহিম", nameEn: "Rahim", dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date(`${year}-01-05`) } });
  id.student = (await db.user.create({ data: { schoolId: S, username: `${year}-0001`, passwordHash: pw, roles: { create: { role: "STUDENT" } } } })).id;
  await db.student.update({ where: { id: student.id }, data: { userId: id.student } });
  id.guardian = (await db.user.create({ data: { schoolId: S, phone: "01811000001", roles: { create: { role: "GUARDIAN" } }, guardian: { create: { schoolId: S, name: "করিম উদ্দিন", phone: "01811000001" } } } })).id;
  id.foreign = (await db.user.findFirstOrThrow({ where: { schoolId: other } })).id;
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.auditLog.deleteMany({ where });
    await db.subscription.deleteMany({ where });
    await db.staff.deleteMany({ where });
    await db.student.deleteMany({ where });
    await db.guardian.deleteMany({ where });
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
  await db.user.delete({ where: { id: superUser } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("user list", () => {
  it("everyone with a login, filtered by kind; another school's users never appear", async () => {
    expect(await ids({})).toEqual([id.admin, id.teacher, id.student, id.guardian]);
    expect(await ids({ kind: "staff" })).toEqual([id.admin, id.teacher]);
    expect(await ids({ kind: "student" })).toEqual([id.student]);
    expect(await ids({ kind: "guardian" })).toEqual([id.guardian]);
    expect((await listUsers(sdb(), parseUserFilter({ status: "all" }))).rows.map((u) => u.id)).not.toContain(id.foreign);
  });

  it("finds by name in either language, phone, Student ID; tells who has a password (never the hash)", async () => {
    expect(await ids({ q: "রহিমা" })).toEqual([id.teacher]);
    expect(await ids({ q: "+880 1711-000001" })).toEqual([id.teacher]);
    expect(await ids({ q: `${year}-0001` })).toEqual([id.student]);
    expect(await ids({ q: "করিম" })).toEqual([id.guardian]);
    const [g] = (await listUsers(sdb(), parseUserFilter({ kind: "guardian" }))).rows;
    expect(g.hasPassword).toBe(false);
    expect(JSON.stringify(g)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});

describe("switching a login off and on", () => {
  it("off: logged out everywhere and can't log in; the person's record stays", async () => {
    const before = (await db.user.findUniqueOrThrow({ where: { id: id.teacher } })).sessionVersion;
    expect(await setUserActive(sdb(), S, id.teacher, false, id.admin)).toEqual({ ok: true });
    const u = await db.user.findUniqueOrThrow({ where: { id: id.teacher }, include: { staff: true } });
    expect([u.isActive, u.sessionVersion, u.staff?.isActive]).toEqual([false, before + 1, true]);
    expect(await authenticate({ schoolId: S, identifier: "01711000001", password: "Old@12345" })).toEqual({ ok: false, reason: "inactive" });
    expect(await ids({ status: "inactive" })).toEqual([id.teacher]);
    expect(await setUserActive(sdb(), S, id.teacher, true, id.admin)).toEqual({ ok: true });
    expect(await authenticate({ schoolId: S, identifier: "01711000001", password: "Old@12345" })).toMatchObject({ ok: true });
  });

  it("not yourself, not the last admin, not another school's user", async () => {
    expect(await setUserActive(sdb(), S, id.admin, false, id.admin)).toEqual({ ok: false, error: "self" });
    expect(await setUserActive(sdb(), S, id.admin, false, id.teacher)).toEqual({ ok: false, error: "lastAdmin" });
    expect(await setUserActive(sdb(), S, id.foreign, false, id.admin)).toEqual({ ok: false, error: "notFound" });
    expect((await db.user.findUniqueOrThrow({ where: { id: id.foreign } })).isActive).toBe(true);
  });
});

describe("password reset by the admin", () => {
  it("gives a one-time password: old one stops, account unlocks, must choose a new one", async () => {
    await db.user.update({ where: { id: id.student }, data: { failedLoginCount: 4, lockedUntil: new Date(Date.now() + 3600_000) } });
    const r = await adminResetPassword(sdb(), S, id.student, id.admin);
    if (!r.ok) throw new Error(r.error);
    expect(r.tempPassword).toMatch(/^[a-zA-Z2-9]{10}$/);
    const u = await db.user.findUniqueOrThrow({ where: { id: id.student } });
    expect([u.mustChangePassword, u.failedLoginCount, u.lockedUntil]).toEqual([true, 0, null]);
    expect(await authenticate({ schoolId: S, identifier: `${year}-0001`, password: "Old@12345" })).toEqual({ ok: false, reason: "invalid" });
    // The new password is right: the answer is "logged in" or, if the school hasn't switched student
    // logins on for this class, "studentLoginOff" — never "invalid".
    const withNew = await authenticate({ schoolId: S, identifier: `${year}-0001`, password: r.tempPassword });
    expect(withNew.ok || withNew.reason === "studentLoginOff").toBe(true);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, action: "PASSWORD_RESET", entityId: String(id.student) } });
    expect(JSON.stringify(log)).not.toContain(r.tempPassword); // the password is never logged
  });

  it("refuses: your own (use Change password), switched-off logins, OTP-only guardians, other schools", async () => {
    expect(await adminResetPassword(sdb(), S, id.admin, id.admin)).toEqual({ ok: false, error: "useOwnPage" });
    await setUserActive(sdb(), S, id.teacher, false, id.admin);
    expect(await adminResetPassword(sdb(), S, id.teacher, id.admin)).toEqual({ ok: false, error: "inactive" });
    expect(await adminResetPassword(sdb(), S, id.guardian, id.admin)).toEqual({ ok: false, error: "otpOnly" });
    expect(await adminResetPassword(sdb(), S, id.foreign, id.admin)).toEqual({ ok: false, error: "notFound" });
  });
});
