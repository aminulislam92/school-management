// npm run test:db — the school's change log page (T5.19).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { auditChoices, auditLog, auditLogAll } from "./audit-log";
import { AUDIT_PAGE_SIZE, parseAuditParams } from "./audit-query";

const run = Date.now().toString(36);
let S: number;
let actor: number; // the super admin: no school
let admin: number;
let planId: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `AL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `al-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `al-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Head Admin", adminNameBn: "প্রধান অ্যাডমিন", adminEmail: `al-${run}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S } })).id;
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  const line = (n: number, extra: object) => ({ schoolId: S, action: "UPDATE", entity: "Student", entityId: String(n), createdAt: new Date(Date.UTC(2026, 10, 1 + (n % 20), 6)), ...extra });
  await db.auditLog.createMany({
    data: [
      ...Array.from({ length: AUDIT_PAGE_SIZE + 5 }, (_, i) => line(i, { userId: admin, before: { roll: i }, after: { roll: i + 1 } })),
      line(100, { userId: actor, action: "SMS_CREDITS", entity: "School", entityId: String(S), after: { credits: 500 } }),
      line(101, { userId: null, action: "CREATE", entity: "Notice", after: { title: "x" } }),
    ],
  });
  // another school's / the platform's own line: never in this school's log
  await db.auditLog.create({ data: { schoolId: null, userId: actor, action: "UPDATE", entity: "Plan", entityId: "1" } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.auditLog.deleteMany({ where: { OR: [where, { userId: actor }] } });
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

describe("audit log", () => {
  it("pages newest first, only this school, with who did it", async () => {
    const p1 = await auditLog(sdb(), S, parseAuditParams({}));
    expect(p1.total).toBe(AUDIT_PAGE_SIZE + 7);
    expect([p1.rows.length, p1.pages]).toEqual([AUDIT_PAGE_SIZE, 2]);
    expect(p1.rows.every((r, i) => i === 0 || r.createdAt <= p1.rows[i - 1].createdAt)).toBe(true);
    const all = p1.rows.concat((await auditLog(sdb(), S, parseAuditParams({ page: "2" }))).rows);
    const by = (entity: string) => all.find((r) => r.entity === entity)!.by;
    expect(by("Student")).toEqual({ platform: false, nameBn: "প্রধান অ্যাডমিন", nameEn: "Head Admin" });
    expect(by("School")).toMatchObject({ platform: true });
    expect(by("Notice")).toBeNull(); // the system
    // a page past the end shows the last one
    expect((await auditLog(sdb(), S, parseAuditParams({ page: "99" }))).page).toBe(2);
  });

  it("filters", async () => {
    expect((await auditLog(sdb(), S, parseAuditParams({ entity: "Notice" }))).total).toBe(1);
    expect((await auditLog(sdb(), S, parseAuditParams({ action: "SMS_CREDITS" }))).total).toBe(1);
    expect((await auditLog(sdb(), S, parseAuditParams({ user: String(admin) }))).total).toBe(AUDIT_PAGE_SIZE + 5);
    expect((await auditLog(sdb(), S, parseAuditParams({ entity: "Student", q: "7" }))).rows.map((r) => r.entityId)).toEqual(["7"]);
    // 1 Nov (Dhaka) holds n % 20 === 0: 0, 20, 40, 100
    expect((await auditLog(sdb(), S, parseAuditParams({ from: "2026-11-01", to: "2026-11-01" }))).total).toBe(4);
    expect((await auditLog(sdb(), S, parseAuditParams({ entity: "Plan" }))).total).toBe(0);
  });

  it("the filter lists hold only what is in this school's log", async () => {
    const c = await auditChoices(sdb(), S);
    expect(c.entities).toEqual(["Notice", "School", "Student"]);
    expect(c.actions).toEqual(["CREATE", "SMS_CREDITS", "UPDATE"]);
    expect(c.users.map((u) => u.id)).toEqual([admin, actor]); // the school's people first, the platform last
  });

  it("everything for a file, newest first", async () => {
    const all = await auditLogAll(sdb(), S, parseAuditParams({ entity: "Student" }));
    expect([all.rows.length, all.more]).toEqual([AUDIT_PAGE_SIZE + 5, false]);
  });
});
