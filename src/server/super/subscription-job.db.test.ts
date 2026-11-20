// npm run test:db — the daily subscription job (T6.1).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { NewSchoolInput } from "./school-schema";
import { createSchool } from "./schools";
import { daytime } from "@/server/sms/admin-notice";
import { runSubscriptionJob } from "./subscription-job";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
let subId: number;
const only = () => ({ only: [S] });
const sms = () => db.smsMessage.findMany({ where: { schoolId: S }, orderBy: { id: "asc" } });
const sub = () => db.subscription.findUniqueOrThrow({ where: { id: subId } });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SJ ${run}`, price: "500", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sj-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `sj-${run}`, nameBn: "ডেমো স্কুল", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `sj-${run}@school.test`, adminPhone: "01712345678",
    }),
    actor, new Date("2026-10-01T00:00:00Z"),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.subscription.deleteMany({ where: { schoolId: S } });
  // paid for November (Dhaka days), as the super admin's form saves it
  subId = (await db.subscription.create({ data: { schoolId: S, planId, status: "ACTIVE", startsAt: new Date("2026-10-31T18:00:00Z"), endsAt: new Date("2026-11-30T17:59:59.999Z") } })).id;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.smsMessage.deleteMany({ where });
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

describe("daytime", () => {
  it("now between 09:00 and 21:00 Dhaka, else the next 09:00", () => {
    expect(daytime(new Date("2026-11-25T04:00:00Z"))).toBeNull(); // 10:00
    expect(daytime(new Date("2026-11-24T18:30:00Z"))).toEqual(new Date("2026-11-25T03:00:00Z")); // 00:30 → 09:00 today
    expect(daytime(new Date("2026-11-25T16:00:00Z"))).toEqual(new Date("2026-11-26T03:00:00Z")); // 22:00 → tomorrow
  });
});

describe("subscription job", () => {
  it("nothing while more than 7 days are left", async () => {
    expect(await runSubscriptionJob(new Date("2026-11-20T06:00:00Z"), only())).toEqual({ schools: 1, changed: [], reminders: 0 });
    expect(await sms()).toHaveLength(0);
  });

  it("7 days left: one free SMS to the admin, at 09:00 if it's night, never twice", async () => {
    expect((await runSubscriptionJob(new Date("2026-11-24T18:30:00Z"), only())).reminders).toBe(1); // 00:30 Dhaka, 25 Nov
    const [m] = await sms();
    expect(m).toMatchObject({ to: "01712345678", credits: 0, purpose: "SYSTEM", status: "QUEUED", refKey: `sub:${subId}:ending:01712345678`, sendAfter: new Date("2026-11-25T03:00:00Z") });
    expect(m.body).toContain("ডেমো স্কুল");
    expect(m.body).toContain("30-11-2026");
    expect((await runSubscriptionJob(new Date("2026-11-26T06:00:00Z"), only())).reminders).toBe(0);
    expect(await db.schoolSetting.findUniqueOrThrow({ where: { schoolId: S } })).toMatchObject({ smsCreditBalance: 0 }); // nothing taken
    expect(await db.smsCreditTransaction.count({ where: { schoolId: S } })).toBe(0);
  });

  it("ended → GRACE (7 days, audited as the system), with its own reminder", async () => {
    const r = await runSubscriptionJob(new Date("2026-12-01T05:00:00Z"), only());
    expect(r).toMatchObject({ changed: [{ schoolId: S, from: "ACTIVE", to: "GRACE" }], reminders: 1 });
    expect(await sub()).toMatchObject({ status: "GRACE", graceEndsAt: new Date("2026-12-07T17:59:59.999Z") });
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "Subscription", entityId: String(subId) } });
    expect(log).toMatchObject({ userId: null, action: "STATUS", before: { status: "ACTIVE", graceEndsAt: null }, after: { status: "GRACE", graceEndsAt: "2026-12-07" } });
    expect((await sms()).at(-1)!.refKey).toBe(`sub:${subId}:grace:01712345678`);
    expect((await runSubscriptionJob(new Date("2026-12-03T05:00:00Z"), only())).changed).toEqual([]);
  });

  it("grace over → SUSPENDED (view-only), reminder once", async () => {
    const r = await runSubscriptionJob(new Date("2026-12-08T05:00:00Z"), only());
    expect(r).toMatchObject({ changed: [{ from: "GRACE", to: "SUSPENDED" }], reminders: 1 });
    expect((await sub()).status).toBe("SUSPENDED");
    expect((await sms()).map((m) => m.refKey!.split(":")[2])).toEqual(["ending", "grace", "suspended"]);
    expect(await runSubscriptionJob(new Date("2026-12-20T05:00:00Z"), only())).toMatchObject({ changed: [], reminders: 0 });
  });

  it("a new subscription opens it again; a renewal entered early means no reminders", async () => {
    const jan = await db.subscription.create({ data: { schoolId: S, planId, status: "ACTIVE", startsAt: new Date("2026-12-20T18:00:00Z"), endsAt: new Date("2027-01-20T17:59:59.999Z") } });
    await db.subscription.create({ data: { schoolId: S, planId, status: "ACTIVE", startsAt: new Date("2027-01-20T18:00:00Z"), endsAt: new Date("2027-02-20T17:59:59.999Z") } });
    expect(await runSubscriptionJob(new Date("2027-01-17T05:00:00Z"), only())).toMatchObject({ changed: [], reminders: 0 }); // 3 days left, but February is paid
    expect((await db.subscription.findUniqueOrThrow({ where: { id: jan.id } })).status).toBe("ACTIVE");
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subId } })).status).toBe("SUSPENDED"); // the old one stays as it was
  });

  it("a CLOSED school is left alone", async () => {
    await db.school.update({ where: { id: S }, data: { status: "CLOSED" } });
    expect((await runSubscriptionJob(new Date("2027-06-01T05:00:00Z"), only())).schools).toBe(0);
    await db.school.update({ where: { id: S }, data: { status: "ACTIVE" } });
  });
});
