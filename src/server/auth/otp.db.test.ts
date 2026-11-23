// npm run test:db — guardian login by SMS code (T5.11): who gets a code, limits, wrong tries,
// the account made on first login, staff numbers refused, a child must be studying.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { OTP_MAX_ATTEMPTS, requestOtp, verifyOtp } from "./otp";
import { requestPasswordReset } from "./password-reset";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const id: Record<string, number> = {};
let clock = new Date("2026-11-12T04:00:00Z");
const later = (s: number) => (clock = new Date(clock.getTime() + s * 1000));
const G = "01711000001"; // a guardian with a child studying
const LEFT = "01811000002"; // a guardian whose only child left
const STAFF = "01911000003"; // a teacher, also a guardian
/** The code from the SMS just queued for `to` (Bangla digits → 0-9). */
const codeFor = async (to: string) => {
  const m = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, to, purpose: "OTP" }, orderBy: { id: "desc" } });
  return /([০-৯]{6})/.exec(m.body)![1].replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
};

// The code times as the platform starts (T14.7); what the local database had is put back after.
let keptMinutes: { otpMinutes: number; resetCodeMinutes: number } | null = null;
const setMinutes = (otpMinutes: number, resetCodeMinutes: number) =>
  db.platformSetting.upsert({ where: { id: 1 }, update: { otpMinutes, resetCodeMinutes }, create: { id: 1, otpMinutes, resetCodeMinutes } });

beforeAll(async () => {
  keptMinutes = await db.platformSetting.findUnique({ where: { id: 1 }, select: { otpMinutes: true, resetCodeMinutes: true } });
  await setMinutes(5, 10);
  planId = (await db.plan.create({ data: { name: `OT ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ot-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `ot-${run}`, nameBn: "ডেমো", nameEn: "Demo", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `ot-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 20 } });
  const child = async (phone: string, status: "ACTIVE" | "LEFT") => {
    const s = await db.student.create({ data: { schoolId: S, studentCode: `c-${phone}`, nameBn: "ছাত্র", nameEn: "Kid", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status } });
    const g = await db.guardian.create({ data: { schoolId: S, name: "অভিভাবক", phone } });
    await db.studentGuardian.create({ data: { studentId: s.id, guardianId: g.id, relation: "FATHER", isPrimary: true } });
    return g.id;
  };
  id.g = await child(G, "ACTIVE");
  await child(LEFT, "LEFT");
  await child(STAFF, "ACTIVE");
  await db.user.create({ data: { schoolId: S, phone: STAFF, passwordHash: "x", roles: { create: [{ role: "TEACHER" }] } } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.otpCode.deleteMany({ where });
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.guardian.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  if (keptMinutes) await setMinutes(keptMinutes.otpMinutes, keptMinutes.resetCodeMinutes);
  await db.$disconnect();
});

describe("guardian login by SMS code", () => {
  it("the same answer for any number; an SMS only to a guardian with a child studying", async () => {
    expect(await requestOtp(S, "abc", clock)).toEqual({ ok: false, error: "phone" });
    const r = await requestOtp(S, "+880 1711-000001", clock);
    expect(r).toMatchObject({ ok: true, phone: G });
    expect(r.ok && r.messageId).toBeGreaterThan(0);
    expect(await requestOtp(S, "01611999999", clock)).toEqual({ ok: true, phone: "01611999999", messageId: null, minutes: 5 }); // nobody here
    expect(await requestOtp(S, LEFT, clock)).toEqual({ ok: true, phone: LEFT, messageId: null, minutes: 5 }); // child left
    const m = await db.smsMessage.findMany({ where: { schoolId: S }, select: { to: true, purpose: true, body: true } });
    expect(m).toHaveLength(1);
    expect(m[0].body).toMatch(/^আপনার লগইন কোড [০-৯]{6}। ৫ মিনিট বৈধ।/);
  });

  it("one a minute, five an hour — for any number alike", async () => {
    expect(await requestOtp(S, G, clock)).toEqual({ ok: false, error: "wait", seconds: 60 });
    expect(await requestOtp(S, "01611999999", later(30))).toEqual({ ok: false, error: "wait", seconds: 30 });
    for (let i = 0; i < 4; i++) expect(await requestOtp(S, "01611999999", later(61))).toMatchObject({ ok: true });
    expect(await requestOtp(S, "01611999999", later(61))).toEqual({ ok: false, error: "tooMany" });
  });

  it("wrong tries use the code up; a new code replaces the old one", async () => {
    const old = await codeFor(G);
    later(61);
    await requestOtp(S, G, clock);
    const code = await codeFor(G);
    expect(await verifyOtp(S, G, old === code ? "000000" : old, clock)).toEqual({ ok: false, error: "invalid" }); // the old one is gone
    for (let i = 1; i < OTP_MAX_ATTEMPTS; i++) expect(await verifyOtp(S, G, "99999x", clock)).toEqual({ ok: false, error: "invalid" });
    expect(await verifyOtp(S, G, code, clock)).toEqual({ ok: false, error: "invalid" }); // five wrong: dead
  });

  it("right code: the guardian's account is made, linked, logged; the code works once; expired codes don't", async () => {
    later(61);
    await requestOtp(S, G, clock);
    const code = await codeFor(G);
    const r = await verifyOtp(S, G, ` ${code.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)])} `, clock); // Bangla digits are fine
    expect(r).toMatchObject({ ok: true, user: { schoolId: S, roles: ["GUARDIAN"], mustChangePassword: false } });
    const g = await db.guardian.findUniqueOrThrow({ where: { id: id.g } });
    expect(g.userId).toBe(r.ok ? r.user.id : -1);
    expect(await db.auditLog.count({ where: { schoolId: S, action: "OTP_LOGIN" } })).toBe(1);
    expect(await verifyOtp(S, G, code, clock)).toEqual({ ok: false, error: "invalid" });
    // second login: the same account
    later(61);
    await requestOtp(S, G, clock);
    const again = await verifyOtp(S, G, await codeFor(G), clock);
    expect(again.ok && again.user.id).toBe(r.ok && r.user.id);
    later(61);
    await requestOtp(S, G, clock);
    expect(await verifyOtp(S, G, await codeFor(G), later(6 * 60))).toEqual({ ok: false, error: "invalid" });
  });

  it("a staff member's number: use the password; a switched-off guardian: refused", async () => {
    await requestOtp(S, STAFF, later(61));
    expect(await verifyOtp(S, STAFF, await codeFor(STAFF), clock)).toEqual({ ok: false, error: "usePassword" });
    const u = await db.user.findFirstOrThrow({ where: { schoolId: S, phone: G } });
    await db.user.update({ where: { id: u.id }, data: { isActive: false } });
    expect(await requestOtp(S, G, later(3600))).toMatchObject({ ok: true }); // a new hour: five more
    expect(await verifyOtp(S, G, await codeFor(G), clock)).toEqual({ ok: false, error: "inactive" });
  });

  it("forgot password: a staff member's code goes by SMS to their own number", async () => {
    await requestPasswordReset({ identifier: STAFF, schoolId: S }, { now: clock });
    const m = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, to: STAFF, refKey: { startsWith: "reset:" } } });
    expect([m.purpose, /^পাসওয়ার্ড রিসেটের কোড [০-৯]{6}। ১০ মিনিট বৈধ।/.test(m.body)]).toEqual(["OTP", true]);
  });

  it("T14.7 the time the super admin set: in the code's end and in the SMS; codes already sent keep theirs", async () => {
    later(3600);
    await requestOtp(S, G, clock);
    const first = await db.otpCode.findFirstOrThrow({ where: { schoolId: S, phone: G }, orderBy: { id: "desc" } });
    expect(first.expiresAt.getTime() - clock.getTime()).toBe(5 * 60_000);
    await setMinutes(7, 15);
    expect((await db.otpCode.findUniqueOrThrow({ where: { id: first.id } })).expiresAt).toEqual(first.expiresAt); // unchanged
    later(61);
    expect(await requestOtp(S, G, clock)).toMatchObject({ ok: true, minutes: 7 });
    const second = await db.otpCode.findFirstOrThrow({ where: { schoolId: S, phone: G }, orderBy: { id: "desc" } });
    expect(second.expiresAt.getTime() - clock.getTime()).toBe(7 * 60_000);
    const sms = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, refKey: `otp:${second.id}` } });
    expect(sms.body).toMatch(/^আপনার লগইন কোড [০-৯]{6}। ৭ মিনিট বৈধ।/);
    expect(await requestPasswordReset({ identifier: STAFF, schoolId: S }, { now: clock })).toEqual({ minutes: 15 });
    await setMinutes(5, 10);
  });

  it("no credits: the code isn't sent, and the guardian is told", async () => {
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 0 } });
    expect(await requestOtp(S, G, later(3600))).toEqual({ ok: false, error: "credits" });
  });
});
