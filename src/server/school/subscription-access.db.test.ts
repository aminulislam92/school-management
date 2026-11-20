// npm run test:db — view-only mode, as the write guard sees it (T6.2).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { isReadOnly } from "@/server/auth/dal";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { schoolSubscription } from "./subscription-access";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const day = 86_400_000;

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `RO ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ro-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `ro-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `ro-${run}@school.test`, adminPhone: "",
    }),
    actor, new Date(),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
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

describe("view-only mode", () => {
  it("a new school's trial: everything works", async () => {
    expect(await schoolSubscription(S)).toMatchObject({ phase: "ok", readOnly: false });
    expect(await isReadOnly({ schoolId: S })).toBe(false);
  });

  it("ended and grace over: view-only, even before the night job has run", async () => {
    await db.subscription.updateMany({ where: { schoolId: S }, data: { startsAt: new Date(Date.now() - 60 * day), endsAt: new Date(Date.now() - 20 * day) } });
    expect(await schoolSubscription(S)).toMatchObject({ phase: "suspended", readOnly: true, status: "SUSPENDED" });
    expect(await isReadOnly({ schoolId: S })).toBe(true);
  });

  it("still in grace: saving works", async () => {
    await db.subscription.updateMany({ where: { schoolId: S }, data: { endsAt: new Date(Date.now() - 2 * day) } });
    expect(await schoolSubscription(S)).toMatchObject({ phase: "grace", readOnly: false });
  });

  it("a new subscription opens a view-only school at once", async () => {
    await db.subscription.updateMany({ where: { schoolId: S }, data: { status: "SUSPENDED", endsAt: new Date(Date.now() - 20 * day) } });
    expect(await isReadOnly({ schoolId: S })).toBe(true);
    await db.subscription.create({ data: { schoolId: S, planId, status: "ACTIVE", startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 30 * day) } });
    expect(await isReadOnly({ schoolId: S })).toBe(false);
  });

  it("the super admin (no school) is never blocked", async () => {
    expect(await isReadOnly({ schoolId: null })).toBe(false);
  });
});
