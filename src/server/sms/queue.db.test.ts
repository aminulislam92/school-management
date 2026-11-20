// npm run test:db
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { changeCredits, enqueueSms, planSms, refundSms } from "./queue";

const run = Date.now().toString(36);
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
}, 60_000);

afterAll(async () => {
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


const balance = async (schoolId = S) => (await db.schoolSetting.findFirstOrThrow({ where: { schoolId }, select: { smsCreditBalance: true } })).smsCreditBalance;
const bn = "প্রিয় অভিভাবক, আজ রহিম উদ্দিন (ষষ্ঠ শ্রেণি) অনুপস্থিত। - ডেমো উচ্চ বিদ্যালয়, জামালপুর সদর"; // > 70 → 2 parts

describe("SMS queue and credits", () => {
  it("credits: add, take (never below 0), history kept", async () => {
    expect(await changeCredits(sdb(), S, 10, "PURCHASE", "first pack", "50.00")).toEqual({ ok: true, balance: 10 });
    expect(await changeCredits(sdb(), S, -11, "ADJUSTMENT", null)).toEqual({ ok: false, error: "below" });
    expect(await changeCredits(sdb(), S, 0, "ADJUSTMENT", null)).toEqual({ ok: false, error: "zero" });
    expect(await db.smsCreditTransaction.count({ where: { schoolId: S } })).toBe(1);
  });

  it("plan: numbers cleaned, bad ones and duplicates skipped, parts and credits counted", async () => {
    const p = await planSms(sdb(), [{ to: "+880 1712-345678", body: bn }, { to: "০১৮১১১১১১১১", body: "Rahim is absent today." }, { to: "12345", body: "x" }, { to: "01712345678", body: bn }, { to: "01911111111", body: "  " }], "ABSENT");
    expect(p.messages.map((m) => [m.to, m.parts, m.credits])).toEqual([["01712345678", 2, 2], ["01811111111", 1, 1]]);
    expect(p.skipped.map((s) => s.reason)).toEqual(["phone", "duplicate", "empty"]);
    expect([p.credits, p.balance]).toEqual([3, 10]);
  });

  it("queues and takes credits in one go; not enough for all → nothing queued", async () => {
    const r = await enqueueSms(sdb(), S, [{ to: "01712345678", body: bn }, { to: "01811111111", body: "Hello" }], "ABSENT");
    expect(r).toMatchObject({ ok: true, queued: 2, credits: 3, parts: 3 });
    expect(await balance()).toBe(7);
    const msgs = await db.smsMessage.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { to: true, parts: true, credits: true, status: true, purpose: true } });
    expect(msgs.map((m) => [m.to, m.parts, m.credits, m.status, m.purpose])).toEqual([["01712345678", 2, 2, "QUEUED", "ABSENT"], ["01811111111", 1, 1, "QUEUED", "ABSENT"]]);
    const many = Array.from({ length: 4 }, (_, i) => ({ to: `0171000000${i}`, body: bn })); // 8 credits > 7
    expect(await enqueueSms(sdb(), S, many, "BULK")).toEqual({ ok: false, error: "credits", needed: 8, balance: 7, skipped: [] });
    expect([await db.smsMessage.count({ where: { schoolId: S } }), await balance()]).toEqual([2, 7]);
    expect(await enqueueSms(sdb(), S, [{ to: "123", body: "x" }], "BULK")).toMatchObject({ ok: false, error: "nothing" });
  });

  it("two sends at the same moment can't spend the same credits", async () => {
    const one = Array.from({ length: 3 }, (_, i) => ({ to: `0172000000${i}`, body: bn })); // 6 credits each; 7 left
    const [a, b] = await Promise.all([enqueueSms(sdb(), S, one, "BULK"), enqueueSms(sdb(), S, one, "BULK")]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(await balance()).toBe(1);
  });

  it("credits are taken whichever way it goes (phones or provider)", async () => {
    await changeCredits(sdb(), S, 2, "PURCHASE", null);
    const p = await planSms(sdb(), [{ to: "01712345678", body: bn }], "BULK");
    expect([p.driver, p.credits]).toEqual(["MOBILE_GATEWAY", 2]); // the platform default: phones first
    expect(await enqueueSms(sdb(), S, [{ to: "01712345678", body: "Your code is 123456" }], "OTP")).toMatchObject({ ok: true, credits: 1 });
    expect(await balance()).toBe(2);
  });

  it("refund once when a message fails for good; another school can't touch it", async () => {
    const m = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, credits: 2 }, select: { id: true } });
    expect(await refundSms(forSchool(other), other, m.id)).toBe(0);
    expect(await refundSms(sdb(), S, m.id)).toBe(2);
    expect(await refundSms(sdb(), S, m.id)).toBe(0);
    expect([await balance(), await balance(other)]).toEqual([4, 0]);
    const sum = await db.smsCreditTransaction.aggregate({ where: { schoolId: S }, _sum: { credits: true } });
    expect(sum._sum.credits).toBe(4); // the history adds up to the balance
  });
});
