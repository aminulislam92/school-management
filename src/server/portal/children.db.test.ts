// npm run test:db — whose data the portal shows (T5.13): a guardian's own children who study
// here, a student only themselves, never another family's child or another school's.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { bell, notify } from "@/server/notifications/notify";
import { notifyAbsence, portalUsers } from "@/server/notifications/portal-events";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { myChildren, ownsEnrollment, type Portal } from "./children";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `PO ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `po-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`po-${run}`);
  other = await make(`po2-${run}`);
  for (const sch of [S, other]) await db.academicSession.updateMany({ where: { schoolId: sch }, data: { isCurrent: true } });
  const session = (await db.academicSession.findFirstOrThrow({ where: { schoolId: S, isCurrent: true } })).id;
  const six = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } });
  const sec = (await db.section.create({ data: { schoolId: S, classId: six.id, name: "A" } })).id;
  id.guardianUser = (await db.user.create({ data: { schoolId: S, phone: "01711000001", roles: { create: [{ role: "GUARDIAN" }] } } })).id;
  id.otherGuardianUser = (await db.user.create({ data: { schoolId: S, phone: "01711000002", roles: { create: [{ role: "GUARDIAN" }] } } })).id;
  id.studentUser = (await db.user.create({ data: { schoolId: S, username: `po-${run}-s1`, roles: { create: [{ role: "STUDENT" }] } } })).id;
  const g = (await db.guardian.create({ data: { schoolId: S, name: "অভিভাবক", phone: "01711000001", userId: id.guardianUser } })).id;
  const g2 = (await db.guardian.create({ data: { schoolId: S, name: "অন্য", phone: "01711000002", userId: id.otherGuardianUser } })).id;
  let n = 0;
  const kid = async (nameBn: string, guardian: number, opts: { left?: boolean; userId?: number; enrol?: boolean } = {}) => {
    n++;
    const s = await db.student.create({ data: { schoolId: S, studentCode: `po-${run}-${n}`, nameBn, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date(`2026-01-0${n}`), status: opts.left ? "LEFT" : "ACTIVE", userId: opts.userId } });
    await db.studentGuardian.create({ data: { studentId: s.id, guardianId: guardian, relation: "FATHER", isPrimary: true } });
    const e = opts.enrol === false ? null : await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: session, classId: six.id, sectionId: sec, roll: n } });
    return { s: s.id, e: e?.id ?? 0 };
  };
  const a = await kid("বড়", g, { userId: id.studentUser });
  const b = await kid("ছোট", g, { enrol: false });
  const c = await kid("চলে গেছে", g, { left: true });
  const d = await kid("প্রতিবেশী", g2);
  Object.assign(id, { a: a.s, aE: a.e, b: b.s, c: c.s, d: d.s, dE: d.e });
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.enrollment.deleteMany({ where });
    await db.studentGuardian.deleteMany({ where: { student: where } });
    await db.student.deleteMany({ where });
    await db.guardian.deleteMany({ where });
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

describe("whose data the portal shows", () => {
  it("a guardian: their children studying here, oldest admission first; one with no class this year is still there", async () => {
    const kids = await myChildren(sdb(), { id: id.guardianUser, roles: ["GUARDIAN"] });
    expect(kids.map((k) => [k.studentId, k.roll, k.sectionName])).toEqual([[id.a, 1, "A"], [id.b, null, null]]);
  });

  it("a student: only themselves; nobody else's children; another school sees nothing", async () => {
    expect((await myChildren(sdb(), { id: id.studentUser, roles: ["STUDENT"] })).map((k) => k.studentId)).toEqual([id.a]);
    expect((await myChildren(sdb(), { id: id.otherGuardianUser, roles: ["GUARDIAN"] })).map((k) => k.studentId)).toEqual([id.d]);
    expect(await myChildren(forSchool(other), { id: id.guardianUser, roles: ["GUARDIAN"] })).toEqual([]);
    expect(await myChildren(sdb(), { id: id.guardianUser, roles: ["TEACHER"] })).toEqual([]);
  });

  it("an id from the address must be the chosen child's", async () => {
    const kids = await myChildren(sdb(), { id: id.guardianUser, roles: ["GUARDIAN"] });
    const p = { sdb: sdb(), children: kids, child: kids[0] } as unknown as Portal;
    expect(await ownsEnrollment(p, id.aE)).toBe(true);
    expect(await ownsEnrollment(p, id.dE)).toBe(false); // the neighbour's child
    expect(await ownsEnrollment({ ...p, sdb: forSchool(other) } as Portal, id.aE)).toBe(false);
  });
});

describe("the families' bell (T14.4)", () => {
  it("a studying child's logins: their own and their guardians'; none for one who left", async () => {
    const users = await portalUsers(sdb(), [id.a, id.c, id.d]);
    expect([...(users.get(id.a) ?? [])].sort()).toEqual([id.studentUser, id.guardianUser].sort());
    expect(users.has(id.c)).toBe(false);
    expect(users.get(id.d)).toEqual([id.otherGuardianUser]);
  });

  it("absent today: the child and the guardian are told; marked present again, it goes", async () => {
    await notifyAbsence(sdb(), S, { date: "2026-11-22", nowAbsent: [id.aE], noLongerAbsent: [] });
    expect((await bell(sdb(), id.guardianUser)).rows.map((r) => [r.kind, r.link])).toEqual([["attendance.absent", "/portal/attendance"]]);
    expect((await bell(sdb(), id.studentUser)).unread).toBe(1);
    expect((await bell(sdb(), id.otherGuardianUser)).unread).toBe(0);
    await notifyAbsence(sdb(), S, { date: "2026-11-22", nowAbsent: [], noLongerAbsent: [id.aE] });
    expect((await bell(sdb(), id.guardianUser)).unread).toBe(0);
  });

  it("one set for later (a result's publish time) shows only from then", async () => {
    const later = new Date(Date.now() + 3 * 86_400_000);
    await sdb().$transaction((tx) => notify(tx, { schoolId: S, to: { userIds: [id.guardianUser] }, kind: "result.published", params: { name: "বড়", exam: "FINAL" }, refKey: `later-${run}`, at: later }));
    expect((await bell(sdb(), id.guardianUser)).unread).toBe(0);
    expect((await bell(sdb(), id.guardianUser, new Date(later.getTime() + 1000))).unread).toBe(1);
  });
});

