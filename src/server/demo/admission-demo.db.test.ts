// npm run test:db — the online admission demo (`npm run demo:admission`): a published, open
// circular; made-up children applied through the real rules; some paid in cash, a few rejected;
// run again: nothing more.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { PLAN_FEATURES } from "@/server/super/plan-schema";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { DEMO_CIRCULAR, fillAdmissionDemo } from "./admission-demo";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const NOW = new Date("2026-11-15T06:00:00Z");

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `DA ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [...PLAN_FEATURES] } })).id;
  actor = (await db.user.create({ data: { email: `da-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `da-${run}`, nameBn: "ডেমো ভর্তি স্কুল", nameEn: "Demo Admission School", eiin: "", board: "", levels: ["PRIMARY", "SECONDARY", "HIGHER_SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `da-${run}@school.test`, adminPhone: "",
    }),
    actor, new Date("2026-11-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
});

afterAll(async () => {
  const where = { schoolId: S };
  await db.admissionPayment.deleteMany({ where });
  await db.admissionApplication.deleteMany({ where });
  await db.admissionSeat.deleteMany({ where });
  await db.admissionCircular.deleteMany({ where });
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
  await db.schoolCounter.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
});

describe("online admission demo", () => {
  it("a published circular open now; applications through the real rules; some paid, a few rejected; once only", async () => {
    const r = await fillAdmissionDemo(forSchool(S), S, actor, { now: NOW, scale: 0.5 });
    expect(r.skipped).toBe(false);
    if (r.skipped) return;
    expect(r.failed).toEqual([]);
    expect(r.circulars[0].title).toBe(DEMO_CIRCULAR);
    const apps = await db.admissionApplication.findMany({ where: { schoolId: S }, select: { status: true, seat: { select: { class: { select: { order: true } } } }, groupId: true, createdAt: true } });
    expect(apps.length).toBe(r.applied);
    expect(r.applied).toBeGreaterThan(10);
    expect(apps.filter((a) => a.status === "PAID").length).toBe(r.paid);
    expect(apps.filter((a) => a.status === "REJECTED").length).toBe(r.rejected);
    expect(apps.filter((a) => a.seat.class.order === 12).every((a) => a.groupId !== null)).toBe(true); // Class Nine: the group asked
    expect(apps.every((a) => a.createdAt <= NOW && a.createdAt.getTime() > NOW.getTime() - 8 * 86_400_000)).toBe(true); // over the last week
    const c = await db.admissionCircular.findFirstOrThrow({ where: { schoolId: S, title: DEMO_CIRCULAR }, select: { publishedAt: true } });
    expect(c.publishedAt).not.toBeNull();
    expect(await fillAdmissionDemo(forSchool(S), S, actor, { now: NOW })).toEqual({ skipped: true });
  });
});
