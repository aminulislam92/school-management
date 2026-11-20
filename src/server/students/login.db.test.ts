// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { createSectionLogins, createStudentLogin, loginSections, sectionLogins, studentLoginState } from "./login";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const pw: Record<string, string> = {};
const sdb = () => forSchool(S);
const setFrom = (order: number | null) => db.schoolSetting.update({ where: { schoolId: S }, data: { studentLoginFromOrder: order } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sl-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "লগইন স্কুল", nameEn: "SL School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`sl-${run}`);
  other = await make(`sl2-${run}`);
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.now = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.old = (await db.academicSession.create({ data: { schoolId: S, name: "2025", type: "SCHOOL", startDate: new Date("2025-01-01"), endDate: new Date("2025-12-31") } })).id;
  const cls = async (order: number) => (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order } })).id;
  id.six = await cls(9);
  id.nine = await cls(12);
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "A" } })).id;
  id.nineA = (await db.section.create({ data: { schoolId: S, classId: id.nine, name: "A" } })).id;
  let n = 0;
  const student = async (name: string, sectionId: number | null, classId: number, roll: number, opts: { sessionId?: number; status?: "ACTIVE" | "LEFT" } = {}) => {
    n++;
    const s = await db.student.create({
      data: { schoolId: S, studentCode: `2026-${String(n).padStart(4, "0")}`, nameBn: name, nameEn: name, dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status: opts.status ?? "ACTIVE" },
    });
    if (sectionId) await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: opts.sessionId ?? id.now, classId, sectionId, roll } });
    return s.id;
  };
  id.amin = await student("Amin", id.nineA, id.nine, 1);
  id.bina = await student("Bina", id.nineA, id.nine, 2);
  id.chayan = await student("Chayan", id.nineA, id.nine, 3);
  id.small = await student("Small", id.sixA, id.six, 1);
  id.oldOnly = await student("OldOnly", id.nineA, id.nine, 9, { sessionId: id.old });
  id.left = await student("Left", id.nineA, id.nine, 4, { status: "LEFT" });
  id.foreign = (await db.student.create({ data: { schoolId: other, studentCode: "2026-0001", nameBn: "F", nameEn: "F", dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } })).id;
  await setFrom(12); // from Class Nine
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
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

describe("student logins", () => {
  it("explains why a login can't be made: below the class, not enrolled now, left, switched off", async () => {
    const why = async (sid: number) => (await studentLoginState(sdb(), sid))?.reason;
    expect([await why(id.amin), await why(id.small), await why(id.oldOnly), await why(id.left)]).toEqual([null, "belowClass", "notEnrolled", "left"]);
    expect((await studentLoginState(sdb(), id.small))?.fromClass?.nameEn).toBe("Class Nine");
    expect(await createStudentLogin(sdb(), S, id.small, actor)).toEqual({ ok: false, error: "belowClass" });
    expect(await createStudentLogin(sdb(), S, id.oldOnly, actor)).toEqual({ ok: false, error: "notEnrolled" });
    expect(await createStudentLogin(sdb(), S, id.left, actor)).toEqual({ ok: false, error: "left" });
    expect(await createStudentLogin(sdb(), S, id.foreign, actor)).toEqual({ ok: false, error: "notFound" });
    await setFrom(null);
    expect(await createStudentLogin(sdb(), S, id.amin, actor)).toEqual({ ok: false, error: "studentLoginOff" });
    expect((await loginSections(sdb())).sections).toEqual([]);
    await setFrom(12);
  });

  it("creates one login: Student ID + a one-time password that must be changed at first login", async () => {
    const r = await createStudentLogin(sdb(), S, id.amin, actor);
    if (!r.ok) throw new Error(r.error);
    expect(r.username).toBe("2026-0001");
    expect(r.tempPassword).toMatch(/^.{8,}$/);
    expect(await createStudentLogin(sdb(), S, id.amin, actor)).toEqual({ ok: false, error: "hasLogin" });
    const login = await authenticate({ schoolId: S, identifier: "2026-0001", password: r.tempPassword });
    expect(login.ok && [login.user.roles, login.user.mustChangePassword]).toEqual([["STUDENT"], true]);
    const u = await db.user.findFirstOrThrow({ where: { schoolId: S, username: "2026-0001" }, select: { passwordHash: true } });
    expect(u.passwordHash).not.toContain(r.tempPassword); // only the hash is kept
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "User" }, orderBy: { id: "desc" } });
    expect(JSON.stringify(log.after)).not.toContain(r.tempPassword);
    expect((await studentLoginState(sdb(), id.amin))?.user?.username).toBe("2026-0001");
  });

  it("a whole section: only students without a login; slips in roll order", async () => {
    expect((await loginSections(sdb())).sections.map((s) => s.class.nameEn)).toEqual(["Class Nine"]); // Six is below the limit
    const before = await sectionLogins(sdb(), id.nineA);
    expect(before.map((s) => `${s.roll}:${s.nameEn}:${s.user ? "yes" : "no"}`)).toEqual(["1:Amin:yes", "2:Bina:no", "3:Chayan:no"]); // not Left, not last year's
    const r = await createSectionLogins(sdb(), S, id.nineA, actor);
    if (!r.ok) throw new Error(r.error);
    expect([r.slips.map((s) => `${s.roll}:${s.username}`), r.failed]).toEqual([["2:2026-0002", "3:2026-0003"], 0]);
    expect(new Set(r.slips.map((s) => s.tempPassword)).size).toBe(2); // different passwords
    pw.bina = r.slips[0].tempPassword;
    expect((await authenticate({ schoolId: S, identifier: "2026-0002", password: pw.bina })).ok).toBe(true);
    expect(await createSectionLogins(sdb(), S, id.nineA, actor)).toEqual({ ok: false, error: "nobody" });
    expect(await createSectionLogins(sdb(), S, id.sixA, actor)).toEqual({ ok: false, error: "belowClass" });
    expect(await createSectionLogins(forSchool(other), other, id.nineA, actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("an existing login that is now below the limit can't be used (login check), but stays", async () => {
    await setFrom(13); // from Class Ten now
    const r = await authenticate({ schoolId: S, identifier: "2026-0002", password: pw.bina }); // the right password
    expect(r.ok).toBe(false);
    const state = await studentLoginState(sdb(), id.bina);
    expect([state?.user?.username, state?.reason]).toEqual(["2026-0002", "belowClass"]);
    await setFrom(12);
  });
});
