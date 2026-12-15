// npm run test:db — a demo school's shared logins (T22.4): admin, teacher, accountant, guardian,
// student with one password; saved for the login page; put right again on the next run; a wrong
// password never locks them; only in a demo school.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { authenticate } from "@/server/auth/authenticate";
import { DEMO_PASSWORD, ensureDemoLogins, readDemoLogins } from "./demo-logins";

const run = Date.now().toString(36);
let D: number;
let N: number;
let code: string;
let playId: number;

beforeAll(async () => {
  D = (await db.school.create({ data: { code: `dl-${run}`, nameBn: "ডেমো", nameEn: "Demo", levels: [], isDemo: true } })).id;
  N = (await db.school.create({ data: { code: `dln-${run}`, nameBn: "আসল", nameEn: "Real", levels: [] } })).id;
  await db.staff.create({ data: { schoolId: D, nameEn: "Teacher One", designation: "Assistant Teacher", phone: "01711888001", category: "TEACHER" } });
  await db.staff.create({ data: { schoolId: D, nameEn: "Office One", designation: "Office Assistant", phone: "01711888002", category: "STAFF" } });
  // "students log in from Class Six": the first student (Play) can't, so the demo button is the second's
  await db.schoolSetting.create({ data: { schoolId: D, weeklyHolidays: ["FRI"], studentLoginFromOrder: 9 } });
  const session = await db.academicSession.create({ data: { schoolId: D, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } });
  const enrol = async (studentCode: string, order: number, phone: string) => {
    const c = await db.schoolClass.create({ data: { schoolId: D, nameBn: `ক্লাস ${order}`, nameEn: `Class ${order}`, level: order >= 9 ? "SECONDARY" : "PRE_PRIMARY", order } });
    const sec = await db.section.create({ data: { schoolId: D, classId: c.id, name: "A" } });
    const st = await db.student.create({ data: { schoolId: D, studentCode, nameBn: "ছাত্র", nameEn: "Student", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: D, studentId: st.id, sessionId: session.id, classId: c.id, sectionId: sec.id, roll: 1 } });
    const g = await db.guardian.create({ data: { schoolId: D, name: "অভিভাবক", phone } });
    await db.studentGuardian.create({ data: { studentId: st.id, guardianId: g.id, relation: "FATHER", isPrimary: true } });
    return st.id;
  };
  playId = await enrol(`DP${run}`.slice(0, 20), 1, "01711888004");
  code = `DL${run}`.slice(0, 20);
  await enrol(code, 9, "01711888003");
});

afterAll(async () => {
  const where = { schoolId: { in: [D, N] } };
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.enrollment.deleteMany({ where });
  await db.section.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.guardian.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: [D, N] } } });
});

describe("demo logins (T22.4)", () => {
  it("five logins with one password, saved for the login page", async () => {
    const r = await ensureDemoLogins(D);
    expect(r.missing).toEqual([]);
    expect(r.logins).toEqual([
      { role: "ADMIN", identifier: "admin" }, { role: "TEACHER", identifier: "teacher" }, { role: "ACCOUNTANT", identifier: "accountant" },
      { role: "GUARDIAN", identifier: "guardian" }, { role: "STUDENT", identifier: code },
    ]);
    expect(readDemoLogins((await db.school.findUniqueOrThrow({ where: { id: D } })).demoLogins)).toEqual(r.logins);
    for (const identifier of ["admin", "teacher", "accountant", "guardian"]) {
      expect(await authenticate({ identifier, password: DEMO_PASSWORD, schoolId: D })).toMatchObject({ ok: true });
    }
    const teacher = await db.user.findFirstOrThrow({ where: { schoolId: D, username: "teacher" }, include: { staff: true, roles: true } });
    expect([teacher.staff?.nameEn, teacher.roles.map((x) => x.role)]).toEqual(["Teacher One", ["TEACHER"]]);
    expect((await db.user.findFirstOrThrow({ where: { schoolId: D, username: "accountant" }, include: { staff: true } })).staff?.nameEn).toBe("Office One");
    expect((await db.student.findFirstOrThrow({ where: { schoolId: D, studentCode: code } })).userId).not.toBeNull();
    expect(await authenticate({ identifier: code, password: DEMO_PASSWORD, schoolId: D })).toMatchObject({ ok: true });
    expect((await db.student.findUniqueOrThrow({ where: { id: playId } })).userId).toBeNull();
  });

  it("a wrong password never locks; the next run puts everything back; no new logins", async () => {
    for (let i = 0; i < 7; i++) await authenticate({ identifier: "admin", password: "wrong-one", schoolId: D });
    expect(await authenticate({ identifier: "admin", password: DEMO_PASSWORD, schoolId: D })).toMatchObject({ ok: true });
    const users = await db.user.count({ where: { schoolId: D } });
    await db.user.updateMany({ where: { schoolId: D, username: "teacher" }, data: { passwordHash: "x", isActive: false, mustChangePassword: true } });
    await ensureDemoLogins(D);
    expect(await db.user.count({ where: { schoolId: D } })).toBe(users);
    expect(await authenticate({ identifier: "teacher", password: DEMO_PASSWORD, schoolId: D })).toMatchObject({ ok: true, user: { mustChangePassword: false } });
  });

  it("no student button when no class may log in; the guardian still works", async () => {
    await db.schoolSetting.update({ where: { schoolId: D }, data: { studentLoginFromOrder: null } });
    const r = await ensureDemoLogins(D);
    expect(r.missing).toEqual(["STUDENT"]);
    expect(r.logins.map((l) => l.role)).toEqual(["ADMIN", "TEACHER", "ACCOUNTANT", "GUARDIAN"]);
    expect(await authenticate({ identifier: "guardian", password: DEMO_PASSWORD, schoolId: D })).toMatchObject({ ok: true });
    await db.schoolSetting.update({ where: { schoolId: D }, data: { studentLoginFromOrder: 9 } });
  });

  it("only in a demo school", async () => {
    await expect(ensureDemoLogins(N)).rejects.toThrow(/demo school/);
    expect(await db.user.count({ where: { schoolId: N } })).toBe(0);
  });
});
