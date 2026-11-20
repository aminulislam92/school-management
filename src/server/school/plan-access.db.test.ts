// npm run test:db — a school may use only the modules in its plan (T6.6).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { hasFeature } from "@/server/auth/dal";
import { runMonthlyInvoices } from "@/server/fees/invoices";
import { forSchool } from "@/server/db/school-db";
import { changeCredits } from "@/server/sms/queue";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { schoolFeaturesAt } from "./plan-access";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let basic: number;
let full: number;
const NOW = new Date();

beforeAll(async () => {
  basic = (await db.plan.create({ data: { name: `PA basic ${run}`, price: "300", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance"] } })).id;
  full = (await db.plan.create({ data: { name: `PA full ${run}`, price: "900", billingCycle: "MONTHLY", maxStudents: 500, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `pa-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `pa-${run}`, nameBn: "প্ল্যান", nameEn: "Plan", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(basic), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `pa-${run}@school.test`, adminPhone: "",
    }),
    actor, NOW,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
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
  await db.plan.deleteMany({ where: { id: { in: [basic, full] } } });
  await db.$disconnect();
});

describe("plan modules", () => {
  it("the plan of the subscription that decides today", async () => {
    expect([...(await schoolFeaturesAt(S, NOW))]).toEqual(["attendance"]);
    expect(await hasFeature({ schoolId: S }, "fees")).toBe(false);
    expect(await hasFeature({ schoolId: S }, "attendance")).toBe(true);
    expect(await hasFeature({ schoolId: S }, null)).toBe(true); // core
    expect(await hasFeature({ schoolId: null }, "fees")).toBe(true); // super admin
  });

  it("the monthly fee job leaves a school without fees alone", async () => {
    const r = await runMonthlyInvoices(NOW.toISOString().slice(0, 10));
    expect(r.some((x) => x.school === `pa-${run}`)).toBe(false);
  });

  it("an upgrade switches the modules on at once", async () => {
    await db.subscription.updateMany({ where: { schoolId: S }, data: { planId: full } });
    expect((await schoolFeaturesAt(S, NOW)).has("fees")).toBe(true);
    // and with SMS in the plan, automatic SMS can be charged again
    await changeCredits(forSchool(S), S, 10, "PURCHASE", null);
  });

  it("no subscription at all (old data): every module", async () => {
    await db.subscription.deleteMany({ where: { schoolId: S } });
    expect((await schoolFeaturesAt(S, NOW)).size).toBe(PLAN_FEATURES.length);
  });
});
