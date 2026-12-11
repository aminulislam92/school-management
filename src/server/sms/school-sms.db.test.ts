// npm run test:db — the school's SMS log, credit history and own texts (T5.10).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { DEFAULT_SMS_TEMPLATES } from "@/server/school-defaults";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { parseLogParams } from "./log-query";
import { creditHistory, saveTemplate, smsLog, smsTemplates } from "./school-sms";

const run = Date.now().toString(36);
let S: number;
let other: number;
let actor: number;
let planId: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SL ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sl-${run}@x.test` } })).id;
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
  S = await make(`sl-${run}`);
  other = await make(`sl2-${run}`);
  const msg = (schoolId: number, o: object) => ({ schoolId, to: "01711000001", body: "x", parts: 1, credits: 1, purpose: "BULK" as const, ...o });
  await db.smsMessage.createMany({
    data: [
      msg(S, { status: "DELIVERED", createdAt: new Date("2026-10-05T04:00:00Z") }),
      msg(S, { status: "FAILED", to: "01811000002", credits: 0, error: "not delivered: UNDELIV", createdAt: new Date("2026-11-02T04:00:00Z") }),
      msg(S, { status: "QUEUED", purpose: "ABSENT", parts: 2, credits: 2, createdAt: new Date("2026-11-03T04:00:00Z") }),
      msg(other, { status: "SENT" }),
    ],
  });
  await db.smsCreditTransaction.createMany({ data: [
    { schoolId: S, type: "PURCHASE", credits: 1000, amount: "400", note: "bKash", createdAt: new Date("2026-10-01T04:00:00Z") },
    { schoolId: S, type: "USAGE", credits: -2, note: "ABSENT × 1", createdAt: new Date("2026-11-03T04:00:00Z") },
  ] });
}, 60_000);

afterAll(async () => {
  for (const schoolId of [S, other]) {
    const where = { schoolId };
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
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("SMS log", () => {
  it("only this school's, newest first, with the filters and counts", async () => {
    const all = await smsLog(sdb(), parseLogParams({}));
    expect(all.rows.map((r) => r.status)).toEqual(["QUEUED", "FAILED", "DELIVERED"]);
    expect(all).toMatchObject({ total: 3, pages: 1, credits: 3, counts: { waiting: 1, sent: 0, delivered: 1, failed: 1, cancelled: 0 } });
    expect((await smsLog(sdb(), parseLogParams({ month: "2026-11" }))).total).toBe(2);
    expect((await smsLog(sdb(), parseLogParams({ purpose: "ABSENT" }))).rows.map((r) => r.parts)).toEqual([2]);
    expect((await smsLog(sdb(), parseLogParams({ q: "0002" }))).rows.map((r) => r.error)).toEqual(["not delivered: UNDELIV"]);
    expect((await smsLog(sdb(), parseLogParams({ status: "SENT" }))).total).toBe(0); // the other school's SENT isn't here
  });

  it("credit history, newest first", async () => {
    const c = await creditHistory(sdb());
    expect(c.rows.map((r) => [r.type, r.credits, r.amount])).toEqual([["USAGE", -2, null], ["PURCHASE", 1000, "400"]]);
  });
});

describe("own texts", () => {
  it("every kind is listed, the built-in text when the school has none (older schools)", async () => {
    await db.smsTemplate.deleteMany({ where: { schoolId: S, key: "ABSENT_STREAK" } });
    const t = await smsTemplates(sdb());
    expect(t.map((x) => [x.key, x.isDefault])).toEqual([["ABSENT", true], ["ABSENT_STREAK", true], ["RECEIPT", true], ["RESULT", true], ["DUE_REMINDER", true], ["MARKS_REQUEST", true], ["MARKS_APPROVED", true], ["MARKS_DECLINED", true], ["LEAVE_REQUEST", true], ["LEAVE_APPROVED", true], ["LEAVE_DECLINED", true], ["STUDENT_LEAVE_REQUEST", true], ["STUDENT_LEAVE_APPROVED", true], ["STUDENT_LEAVE_DECLINED", true], ["PROFILE_REQUEST", true], ["PROFILE_APPROVED", true], ["PROFILE_DECLINED", true], ["BANK_CHANGED", true], ["ARRIVED", true], ["DEPARTED", true]]);
  });

  it("saved: used for the next SMS, logged; back to the built-in text", async () => {
    const body = { bodyBn: "{student_name} আজ আসেনি। - {school_name}", bodyEn: "{student_name} is absent. - {school_name}" };
    expect(await saveTemplate(sdb(), S, "ABSENT", body, actor)).toEqual({ changed: true });
    expect(await saveTemplate(sdb(), S, "ABSENT", body, actor)).toEqual({ changed: false });
    expect((await smsTemplates(sdb())).find((x) => x.key === "ABSENT")).toMatchObject({ ...body, isDefault: false });
    expect(await saveTemplate(sdb(), S, "ABSENT_STREAK", { bodyBn: "টানা {days} দিন", bodyEn: "{days} days" }, actor)).toEqual({ changed: true }); // the missing row is made
    // the other school still has the built-in text
    expect((await smsTemplates(forSchool(other))).find((x) => x.key === "ABSENT")?.isDefault).toBe(true);
    const log = await db.auditLog.findFirstOrThrow({ where: { schoolId: S, entity: "SmsTemplate", entityId: "ABSENT" } });
    expect(log.after).toMatchObject({ bodyBn: body.bodyBn });
    await saveTemplate(sdb(), S, "ABSENT", null, actor);
    const d = DEFAULT_SMS_TEMPLATES.find((x) => x.key === "ABSENT")!;
    expect((await smsTemplates(sdb())).find((x) => x.key === "ABSENT")).toMatchObject({ bodyBn: d.bodyBn, isDefault: true });
  });
});
