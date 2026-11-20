// npm run test:db — the SMS queue runner (T5.4) and the gateway phones (T5.6)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { changeCredits, enqueueSms } from "./queue";
import { createHmac } from "node:crypto";
import { handleGatewayEvent, validSignature } from "./gateway-webhook";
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


const now = new Date("2026-11-06T14:00:00+06:00");
const later = (min: number) => new Date(now.getTime() + min * 60_000);
const bn = "প্রিয় অভিভাবক, আজ রহিম উদ্দিন (ষষ্ঠ শ্রেণি) অনুপস্থিত। - ডেমো উচ্চ বিদ্যালয়, জামালপুর সদর"; // 2 parts
const ok = (cost = 25): ProviderSend => ({ ok: true, status: "SENT", externalId: "x1", providerConfigId: null, costPaisa: cost });
const msg = (to: string) => db.smsMessage.findFirstOrThrow({ where: { schoolId: S, to } });
const balance = async () => (await db.schoolSetting.findFirstOrThrow({ where: { schoolId: S }, select: { smsCreditBalance: true } })).smsCreditBalance;
let simId: number;
let n = 0;
const phoneOk = async () => ({ ok: true as const, status: "HANDED_TO_DEVICE" as const, externalId: `g${++n}` });
const ext = `phone-${run}`;
/** This test's school and phone only: the developer's database may hold other queued SMS and real phones. */
const here = () => ({ schoolIds: [S, other], deviceIds: [deviceId] });

describe("SMS queue runner and gateway phones", () => {
  beforeAll(async () => {
    await changeCredits(sdb(), S, 30, "PURCHASE", null);
    // one online phone, one GP SIM with room for 3 parts today, its parts cost 10 paisa
    const d = await db.smsGatewayDevice.create({ data: { name: `test-${run}`, externalId: ext, lastSeenAt: now } });
    deviceId = d.id;
    simId = (await db.smsGatewaySim.create({ data: { deviceId, slot: 2, phone: "01700000001", operator: "GP", dailyLimit: 3, costPaisa: 10 } })).id;
    await enqueueSms(sdb(), S, [{ to: "01711111111", body: "a absent" }], "ABSENT"); // 1 part → phone
    await enqueueSms(sdb(), S, [{ to: "01722222222", body: bn }], "ABSENT"); // 2 parts → phone (room now 0)
    await enqueueSms(sdb(), S, [{ to: "01733333333", body: "c absent" }], "ABSENT"); // no room, urgent → provider
    await enqueueSms(sdb(), S, [{ to: "01744444444", body: "d bulk" }], "BULK"); // no room, waits
    await enqueueSms(sdb(), S, [{ to: "01755555555", body: "e otp" }], "OTP"); // OTP → provider
  });

  it("phones while today's SIM room lasts; urgent to the provider; the rest wait for the morning", async () => {
    const calls: string[] = [];
    const phone: { to: string; slot: number; externalId: string }[] = [];
    const send = async (m: { to: string }) => {
      calls.push(m.to);
      return m.to === "01755555555" ? { ok: false as const, error: "HTTP 503", retry: true, providerConfigId: null, costPaisa: null } : ok();
    };
    const sendToPhone = async (m: { to: string }, p: { slot: number; externalId: string }) => {
      phone.push({ to: m.to, ...p });
      return phoneOk();
    };
    const r = await runSmsQueue(now, { send, sendToPhone, scope: here() });
    expect(r).toMatchObject({ toPhones: 2, sent: 1, waiting: 1, retry: 1, failed: 0 });
    expect(phone).toEqual([{ to: "01711111111", slot: 2, externalId: ext }, { to: "01722222222", slot: 2, externalId: ext }]);
    expect(calls.sort()).toEqual(["01733333333", "01755555555"]);
    const a = await msg("01711111111");
    expect([a.status, a.driver, a.simId, a.externalId]).toEqual(["SENDING", "MOBILE_GATEWAY", simId, "g1"]);
    const c = await msg("01733333333");
    expect([c.status, c.driver, c.costPaisa]).toEqual(["SENT", "PROVIDER_API", 25]);
    expect((await msg("01744444444")).sendAfter?.toISOString()).toBe(new Date("2026-11-07T09:00:00+06:00").toISOString());
    const e = await msg("01755555555");
    expect([e.status, e.attempts, e.sendAfter?.toISOString()]).toEqual(["QUEUED", 1, later(1).toISOString()]);
  });

  it("the phone reports: sent (the SIM's cost), delivered; signatures are checked", async () => {
    const key = "signing-key";
    const raw = JSON.stringify({ deviceId: ext, event: "sms:sent", payload: { messageId: "g1", sentAt: later(1).toISOString() } });
    const ts = String(Math.floor(now.getTime() / 1000));
    const sig = createHmac("sha256", key).update(raw + ts).digest("hex");
    expect(validSignature(raw, ts, sig, key, now)).toBe(true);
    expect(validSignature(raw + " ", ts, sig, key, now)).toBe(false);
    expect(validSignature(raw, ts, sig, key, later(10))).toBe(false); // too old
    expect(await handleGatewayEvent(JSON.parse(raw), later(1))).toBe("sent");
    const a = await msg("01711111111");
    expect([a.status, a.costPaisa, a.sentAt?.toISOString()]).toEqual(["SENT", 10, later(1).toISOString()]);
    expect(await handleGatewayEvent({ deviceId: ext, event: "sms:delivered", payload: { messageId: "g1" } }, later(2))).toBe("delivered");
    expect((await msg("01711111111")).status).toBe("DELIVERED");
    expect(await handleGatewayEvent({ deviceId: "someone-else", event: "sms:sent", payload: { messageId: "g1" } })).toBe("ignored");
    expect(await handleGatewayEvent({ deviceId: ext, event: "system:ping", payload: {} }, later(3))).toBe("ping");
    expect((await db.smsGatewayDevice.findUniqueOrThrow({ where: { id: deviceId } })).lastSeenAt?.toISOString()).toBe(later(3).toISOString());
  });

  it("failed on the phone → routed again; 3 tries → FAILED; 3 failures in a row rest the SIM", async () => {
    expect(await handleGatewayEvent({ deviceId: ext, event: "sms:failed", payload: { messageId: "g2", reason: "RESULT_ERROR_GENERIC_FAILURE" } }, later(3))).toBe("failed");
    const b = await msg("01722222222");
    expect([b.status, b.driver, b.simId, b.error]).toEqual(["QUEUED", null, null, "RESULT_ERROR_GENERIC_FAILURE"]);
    // the SIM has sent 1 part today, room 2: the 2-part message goes to the phone again
    const r = await runSmsQueue(later(4), { send: async () => ok(), sendToPhone: phoneOk, scope: here() });
    expect(r.toPhones).toBe(1);
    for (const id of ["g3", "x", "y"]) {
      const m = await db.smsMessage.findFirst({ where: { schoolId: S, externalId: id } });
      if (m) await handleGatewayEvent({ deviceId: ext, event: "sms:failed", payload: { messageId: id, reason: "blocked" } }, later(5));
    }
    const sim = await db.smsGatewaySim.findUniqueOrThrow({ where: { id: simId } });
    expect(sim.failStreak).toBe(2); // two failures so far (g2, g3)
    // a new urgent message while the SIM is full again: the provider
    await enqueueSms(sdb(), S, [{ to: "01777777777", body: "x" }], "RECEIPT");
    await runSmsQueue(later(6), { send: async () => ok(), sendToPhone: phoneOk, scope: here() });
    const again = await msg("01722222222"); // re-queued after g3 failed → handed to the phone again (g4)
    expect([again.status, again.externalId, (await msg("01777777777")).driver]).toEqual(["SENDING", "g4", "PROVIDER_API"]);
    // third failure in a row → the SIM rests an hour
    await handleGatewayEvent({ deviceId: ext, event: "sms:failed", payload: { messageId: "g4", reason: "blocked" } }, later(6));
    const rested = await db.smsGatewaySim.findUniqueOrThrow({ where: { id: simId } });
    expect([rested.pausedUntil?.toISOString(), rested.failStreak]).toEqual([later(66).toISOString(), 0]);
    // that was its 3rd try (MAX_ATTEMPTS): FAILED for good, its 2 credits given back
    const dead = await msg("01722222222");
    expect([dead.status, dead.credits]).toEqual(["FAILED", 0]);
    // SIM resting → a new urgent message goes by the provider
    await enqueueSms(sdb(), S, [{ to: "01712121212", body: "w" }], "ABSENT");
    const r2 = await runSmsQueue(later(7), { send: async () => ok(), sendToPhone: phoneOk, scope: here() });
    expect([r2.toPhones, (await msg("01712121212")).driver]).toEqual([0, "PROVIDER_API"]);
  });

  it("gateway down → urgent ones go by the provider in the same run; a phone that never sent → routed again", async () => {
    await db.smsGatewaySim.update({ where: { id: simId }, data: { pausedUntil: null, dailyLimit: 100 } });
    await db.smsGatewayDevice.update({ where: { id: deviceId }, data: { lastSeenAt: later(8) } });
    await enqueueSms(sdb(), S, [{ to: "01788888888", body: "y" }], "ABSENT");
    const down = async () => ({ ok: false as const, error: "gateway HTTP 502", retry: true });
    expect(await runSmsQueue(later(8), { send: async () => ok(), sendToPhone: down, scope: here() })).toMatchObject({ toPhones: 0, sent: 1 });
    await enqueueSms(sdb(), S, [{ to: "01799999999", body: "z" }], "ABSENT");
    await runSmsQueue(later(9), { send: async () => ok(), sendToPhone: phoneOk, scope: here() });
    expect((await msg("01799999999")).status).toBe("SENDING");
    const r = await runSmsQueue(later(30), { send: async () => ok(), sendToPhone: phoneOk, scope: here() }); // 21 min, no "sent" report
    expect(r.tidied).toBeGreaterThanOrEqual(1);
    expect((await msg("01799999999")).driver).toBe("PROVIDER_API"); // phone offline by now → provider
  });

  it("not due yet → left alone; never-working failure → FAILED, credits back; two runs send once", async () => {
    const e = await msg("01755555555");
    if (e.status === "QUEUED") {
      const before = await balance();
      await runSmsQueue(later(31), { send: async () => ({ ok: false as const, error: "HTTP 401", retry: false, providerConfigId: null, costPaisa: null }), sendToPhone: phoneOk, scope: here() });
      const e2 = await msg("01755555555");
      expect([e2.status, e2.credits, await balance()]).toEqual(["FAILED", 0, before + 1]);
    }
    await enqueueSms(sdb(), S, [{ to: "01766666666", body: "twice?" }], "RECEIPT");
    let calls = 0;
    const slow = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 50));
      return ok();
    };
    await Promise.all([runSmsQueue(later(40), { send: slow, sendToPhone: phoneOk, scope: here() }), runSmsQueue(later(40), { send: slow, sendToPhone: phoneOk, scope: here() })]);
    expect(calls).toBe(1);
  });
});
