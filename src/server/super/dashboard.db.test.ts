// npm run test:db — the super admin's dashboard (T6.4). Other schools exist in the test
// database too, so this checks this test's own schools and the change it makes.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { platformDashboard } from "./dashboard";
import { NewSchoolInput } from "./school-schema";
import { createSchool } from "./schools";

const run = Date.now().toString(36);
const NOW = new Date();
const day = 86_400_000;
let actor: number;
let planId: number;
const S: Record<string, number> = {};

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `DB ${run}`, price: "600", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `pd-${run}@x.test` } })).id;
  for (const k of ["paid", "grace", "view", "closed"]) {
    const r = await createSchool(
      NewSchoolInput.parse({
        code: `pd${k}-${run}`, nameBn: `ড্যাশ ${k}`, nameEn: `Dash ${k}`, eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `pd${k}-${run}@school.test`, adminPhone: "",
      }),
      actor, NOW,
    );
    if (!r.ok) throw new Error("setup");
    S[k] = r.schoolId;
    await db.subscription.deleteMany({ where: { schoolId: r.schoolId } });
  }
  const sub = (schoolId: number, from: number, to: number) => db.subscription.create({ data: { schoolId, planId, status: "ACTIVE", startsAt: new Date(NOW.getTime() + from * day), endsAt: new Date(NOW.getTime() + to * day) } });
  const paid = await sub(S.paid, -5, 25);
  await sub(S.grace, -40, -2);
  await sub(S.view, -60, -20);
  await sub(S.closed, -5, 25);
  await db.school.update({ where: { id: S.closed }, data: { status: "CLOSED" } });
  await db.student.create({ data: { schoolId: S.paid, studentCode: `pd-${run}`, nameBn: "ক", nameEn: "K", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
  // before the payment, to see the change
  before = await platformDashboard(NOW);
  await db.subscriptionPayment.create({ data: { schoolId: S.paid, subscriptionId: paid.id, amount: "600", method: "CASH", paidAt: NOW } });
}, 60_000);
let before: Awaited<ReturnType<typeof platformDashboard>>;

afterAll(async () => {
  const where = { schoolId: { in: Object.values(S) } };
  await db.subscriptionPayment.deleteMany({ where });
  await db.student.deleteMany({ where });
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
  await db.school.deleteMany({ where: { id: { in: Object.values(S) } } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("platform dashboard", () => {
  it("whom to call: view-only first, then grace; a paid or closed school is not on it", async () => {
    const d = await platformDashboard(NOW);
    const mine = d.watch.filter((w) => Object.values(S).includes(w.id)).map((w) => [w.id, w.group]);
    expect(mine).toEqual([[S.view, "viewOnly"], [S.grace, "grace"]]);
    expect(d.watch.find((w) => w.id === S.grace)).toMatchObject({ plan: `DB ${run}`, daysLeft: 5 });
  });

  it("the payment counts in this month's income; the paid school adds its plan to the monthly income", async () => {
    const d = await platformDashboard(NOW);
    expect(d.income.thisMonth.paisa - before.income.thisMonth.paisa).toBe(60000);
    expect(d.income.thisMonth.payments - before.income.thisMonth.payments).toBe(1);
    expect(d.income.months).toHaveLength(6);
    expect(d.income.months.at(-1)!.month).toBe(d.month);
    expect(d.income.mrrPaisa).toBeGreaterThanOrEqual(60000);
  });

  it("closed schools count apart, their students don't count", async () => {
    const d = await platformDashboard(NOW);
    expect(d.schools.closed).toBeGreaterThanOrEqual(1);
    expect(d.students).toBe(before.students); // the student was there already
    expect(d.schools.groups.grace).toBeGreaterThanOrEqual(1);
    expect(d.schools.groups.viewOnly).toBeGreaterThanOrEqual(1);
  });
});
