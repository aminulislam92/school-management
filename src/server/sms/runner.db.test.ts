// npm run test:db — the SMS queue runner (T5.4)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { changeCredits, enqueueSms } from "./queue";
import { runSmsQueue } from "./runner";
import type { ProviderSend } from "./drivers/provider-api";

const run = Date.now().toString(36);
let keptRouting: Awaited<ReturnType<typeof db.platformSetting.findUnique>> = null;
let deviceId: number;
let S: number;
let other: number;
let actor: number;
let planId: number;
const sdb = () => forSchool(S);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `SMS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `sms-${run}@x.test` } })).id;
  const make = async (code: string) => {
    const r = await createSchool(
      NewSchoolInput.parse({
        code, nameBn: "এসএমএস", nameEn: "SMS School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
        planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `${code}@x.test`, adminPhone: "",
      }),
      actor,
    );
    if (!r.ok) throw new Error("setup");
    return r.schoolId;
  };
  S = await make(`sms-${run}`);
  other = await make(`sms2-${run}`);
  keptRouting = await db.platformSetting.findUnique({ where: { id: 1 } });
  await db.platformSetting.upsert({ where: { id: 1 }, update: { primarySmsDriver: "MOBILE_GATEWAY", otpSmsDriver: "PROVIDER_API", smsFallback: true }, create: { id: 1 } });
}, 60_000);

afterAll(async () => {
  await db.smsMessage.deleteMany({ where: { schoolId: { in: [S, other] } } });
  if (deviceId) {
    await db.smsGatewaySim.deleteMany({ where: { deviceId } });
    await db.smsGatewayDevice.delete({ where: { id: deviceId } });
  }
  if (keptRouting) await db.platformSetting.update({ where: { id: 1 }, data: { primarySmsDriver: keptRouting.primarySmsDriver, otpSmsDriver: keptRouting.otpSmsDriver, smsFallback: keptRouting.smsFallback } });
  else await db.platformSetting.deleteMany({ where: { id: 1 } });
  for (const schoolId of [S, other]) {
    const where = { schoolId };
    await db.smsMessage.deleteMany({ where });
    await db.smsCreditTransaction.deleteMany({ where });
    await db.enrollmentSubject.deleteMany({ where });
    await db.resultAdjustment.deleteMany({ where });
    await db.classTeacherAssignment.deleteMany({ where: { section: where } });
    await db.mark.deleteMany({ where });
    await db.result.deleteMany({ where });
    await db.resultBatch.deleteMany({ where });
    await db.resultConfigWeight.deleteMany({ where: { resultConfig: where } });
    await db.resultConfig.deleteMany({ where });
    await db.examSubject.deleteMany({ where: { exam: where } });
    await db.examClass.deleteMany({ where: { exam: where } });
    await db.exam.deleteMany({ where });
    await db.classSubject.deleteMany({ where: { class: where } });
    await db.subject.deleteMany({ where });
    await db.paymentAllocation.deleteMany({ where: { payment: where } });
    await db.payment.deleteMany({ where });
    await db.invoice.deleteMany({ where });
    await db.schoolCounter.deleteMany({ where });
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


const now = new Date("2026-11-06T14:00:00+06:00");
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const bn = "প্রিয় অভিভাবক, আজ রহিম উদ্দিন (ষষ্ঠ শ্রেণি) অনুপস্থিত। - ডেমো উচ্চ বিদ্যালয়, জামালপুর সদর"; // 2 parts
const ok = (cost = 25): ProviderSend => ({ ok: true, status: "SENT", externalId: "x1", providerConfigId: null, costPaisa: cost });
const msg = (to: string) => db.smsMessage.findFirstOrThrow({ where: { schoolId: S, to } });
const balance = async () => (await db.schoolSetting.findFirstOrThrow({ where: { schoolId: S }, select: { smsCreditBalance: true } })).smsCreditBalance;

describe("SMS queue runner", () => {
  beforeAll(async () => {
    await changeCredits(sdb(), S, 20, "PURCHASE", null);
    // one online phone, one SIM with room for 3 parts today
    const d = await db.smsGatewayDevice.create({ data: { name: `test-${run}`, tokenHash: `t-${run}`, lastSeenAt: now } });
    deviceId = d.id;
    await db.smsGatewaySim.create({ data: { deviceId, slot: 1, phone: "01700000001", operator: "GP", dailyLimit: 3 } });
    await enqueueSms(sdb(), S, [{ to: "01711111111", body: "a absent" }], "ABSENT"); // 1 part → phone
    await enqueueSms(sdb(), S, [{ to: "01722222222", body: bn }], "ABSENT"); // 2 parts → phone (room now 0)
    await enqueueSms(sdb(), S, [{ to: "01733333333", body: "c absent" }], "ABSENT"); // no room, urgent → provider
    await enqueueSms(sdb(), S, [{ to: "01744444444", body: "d bulk" }], "BULK"); // no room, waits
    await enqueueSms(sdb(), S, [{ to: "01755555555", body: "e otp" }], "OTP"); // OTP → provider
  });

  it("phones while today's SIM room lasts; urgent to the provider; the rest wait for the morning", async () => {
    const calls: string[] = [];
    const send = async (m: { to: string }) => {
      calls.push(m.to);
      return m.to === "01755555555" ? { ok: false as const, error: "HTTP 503", retry: true, providerConfigId: null, costPaisa: null } : ok();
    };
    const r = await runSmsQueue(now, { send });
    expect(r).toMatchObject({ toPhones: 2, sent: 1, waiting: 1, retry: 1, failed: 0 });
    expect(calls.sort()).toEqual(["01733333333", "01755555555"]);
    expect([(await msg("01711111111")).driver, (await msg("01722222222")).driver]).toEqual(["MOBILE_GATEWAY", "MOBILE_GATEWAY"]);
    const c = await msg("01733333333");
    expect([c.status, c.driver, c.costPaisa, c.externalId]).toEqual(["SENT", "PROVIDER_API", 25, "x1"]);
    expect((await msg("01744444444")).sendAfter?.toISOString()).toBe(new Date("2026-11-07T09:00:00+06:00").toISOString());
    const e = await msg("01755555555");
    expect([e.status, e.attempts, e.sendAfter?.toISOString(), e.error]).toEqual(["QUEUED", 1, later(1).toISOString(), "HTTP 503"]);
  });

  it("not due yet → left alone; a failure that will never work → FAILED and the credits back", async () => {
    expect(await runSmsQueue(later(0.5), { send: async () => ok() })).toMatchObject({ sent: 0, retry: 0 });
    const before = await balance();
    const r = await runSmsQueue(later(2), { send: async () => ({ ok: false as const, error: "HTTP 401", retry: false, providerConfigId: null, costPaisa: null }) });
    expect(r).toMatchObject({ failed: 1 });
    const e = await msg("01755555555");
    expect([e.status, e.credits]).toEqual(["FAILED", 0]);
    expect(await balance()).toBe(before + 1);
  });

  it("phones offline and the messages not pulled in 15 minutes → urgent ones go by the provider", async () => {
    const r = await runSmsQueue(later(17), { send: async () => ok() });
    expect(r).toMatchObject({ tidied: 2, sent: 2, toPhones: 0 });
    expect([(await msg("01711111111")).status, (await msg("01722222222")).driver]).toEqual(["SENT", "PROVIDER_API"]);
    expect((await msg("01744444444")).status).toBe("QUEUED"); // still waiting for the morning
  });

  it("two runs at once send a message only once", async () => {
    await enqueueSms(sdb(), S, [{ to: "01766666666", body: "twice?" }], "RECEIPT");
    let n = 0;
    const slow = async () => {
      n++;
      await new Promise((r) => setTimeout(r, 50));
      return ok();
    };
    await Promise.all([runSmsQueue(later(18), { send: slow }), runSmsQueue(later(18), { send: slow })]);
    expect(n).toBe(1);
    expect((await msg("01766666666")).status).toBe("SENT");
  });
});
