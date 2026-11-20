// npm run test:db — a school's levels, set by the super admin (T6.7).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { setClassActive } from "@/server/academic/classes";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "./school-schema";
import { schoolLevels, setSchoolLevels } from "./school-levels";
import { createSchool } from "./schools";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const sdb = () => forSchool(S);
const level = async (l: string) => (await schoolLevels(S)).find((r) => r.level === l)!;

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sl-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `sl-${run}`, nameBn: "স্তর", nameEn: "Levels", eiin: "", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `sl-${run}@school.test`, adminPhone: "",
    }),
    actor, new Date(),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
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

describe("school levels", () => {
  it("switching a level on makes its classes (and groups), in order; audited", async () => {
    expect(await level("SECONDARY")).toMatchObject({ on: false, classes: 0 });
    expect(await setSchoolLevels(S, ["SECONDARY", "PRIMARY"], actor)).toEqual({ ok: true, added: ["SECONDARY"], removed: [] });
    expect((await db.school.findUniqueOrThrow({ where: { id: S } })).levels).toEqual(["PRIMARY", "SECONDARY"]);
    expect(await level("SECONDARY")).toMatchObject({ on: true, classes: 5 });
    expect(await sdb().group.count()).toBeGreaterThan(0);
    expect(await db.auditLog.findFirst({ where: { schoolId: S, action: "LEVELS" } })).toMatchObject({ after: { levels: ["PRIMARY", "SECONDARY"], added: ["SECONDARY"] } });
  });

  it("switching it off hides its classes, deletes nothing; the school can't reopen them", async () => {
    expect(await setSchoolLevels(S, ["PRIMARY"], actor)).toEqual({ ok: true, added: [], removed: ["SECONDARY"] });
    const nine = await sdb().schoolClass.findFirstOrThrow({ where: { level: "SECONDARY" } });
    expect(nine.isActive).toBe(false);
    expect(await level("SECONDARY")).toMatchObject({ on: false, classes: 5 });
    expect(await setClassActive(sdb(), S, nine.id, true, actor)).toEqual({ ok: false, error: "levelOff" });
  });

  it("on again: the same classes come back (no copies)", async () => {
    await setSchoolLevels(S, ["PRIMARY", "SECONDARY"], actor);
    expect(await sdb().schoolClass.count({ where: { level: "SECONDARY" } })).toBe(5);
    expect(await sdb().schoolClass.count({ where: { level: "SECONDARY", isActive: true } })).toBe(5);
  });

  it("a level with students this session can't be switched off; at least one level stays", async () => {
    const session = await sdb().academicSession.findFirstOrThrow({ where: { isCurrent: true } });
    const nine = await sdb().schoolClass.findFirstOrThrow({ where: { level: "SECONDARY" } });
    const sec = await db.section.create({ data: { schoolId: S, classId: nine.id, name: "A" } });
    const st = await db.student.create({ data: { schoolId: S, studentCode: `sl-${run}`, nameBn: "ক", nameEn: "K", dateOfBirth: new Date("2012-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
    await db.enrollment.create({ data: { schoolId: S, studentId: st.id, sessionId: session.id, classId: nine.id, sectionId: sec.id, roll: 1 } });
    expect(await setSchoolLevels(S, ["PRIMARY"], actor)).toEqual({ ok: false, error: "hasStudents", level: "SECONDARY", students: 1 });
    expect(await setSchoolLevels(S, [], actor)).toEqual({ ok: false, error: "none" });
    expect(await setSchoolLevels(S, ["NOT_A_LEVEL"], actor)).toEqual({ ok: false, error: "none" });
    expect(await setSchoolLevels(999_999_999, ["PRIMARY"], actor)).toEqual({ ok: false, error: "notFound" });
  });

  it("higher secondary on: a current college session comes with it, once", async () => {
    expect(await sdb().academicSession.count({ where: { type: "COLLEGE" } })).toBe(0);
    expect((await setSchoolLevels(S, ["PRIMARY", "SECONDARY", "HIGHER_SECONDARY"], actor)).ok).toBe(true);
    const college = await sdb().academicSession.findMany({ where: { type: "COLLEGE" } });
    expect(college.map((c) => [c.isCurrent, c.name.length])).toEqual([[true, 7]]); // e.g. "2026-27"
    await setSchoolLevels(S, ["PRIMARY", "SECONDARY"], actor);
    await setSchoolLevels(S, ["PRIMARY", "SECONDARY", "HIGHER_SECONDARY"], actor);
    expect(await sdb().academicSession.count({ where: { type: "COLLEGE" } })).toBe(1);
  });
});
