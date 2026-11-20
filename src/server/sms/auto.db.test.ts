// npm run test:db — automatic SMS (T5.8): absence (only new ones, waits, taken back when
// corrected), receipt, result (GPA + position, waits for a scheduled time, moved, taken back,
// "send to the rest" never twice), switched off, not enough credits, no guardian number.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { dateOnly } from "@/lib/dates";
import { longAbsentees } from "@/server/attendance/streaks";
import { absenceSms, cancelResultSms, moveResultSms, receiptSms, resultSms, resultSmsSummary, type SmsSchool } from "./auto";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
let school: SmsSchool;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const TODAY = "2026-11-12";
const NOW = new Date("2026-11-12T04:00:00Z"); // 10:00 in Dhaka
const msgs = () => db.smsMessage.findMany({ where: { schoolId: S }, orderBy: { id: "asc" }, select: { to: true, body: true, purpose: true, status: true, credits: true, sendAfter: true, refKey: true } });
const balance = async () => (await db.schoolSetting.findUniqueOrThrow({ where: { schoolId: S } })).smsCreditBalance;
const setting = (data: object) => db.schoolSetting.update({ where: { schoolId: S }, data });

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `AS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `as-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `as-${run}`, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `as-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  school = { id: S, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School" };
  await setting({ smsCreditBalance: 100 });
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  const cls = await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } });
  id.class = cls.id;
  id.section = (await db.section.create({ data: { schoolId: S, classId: cls.id, name: "ক" } })).id;
  let n = 0;
  const student = async (nameBn: string, phone: string | null, primary = true) => {
    n++;
    const s = await db.student.create({ data: { schoolId: S, studentCode: `2026-${n}`, nameBn, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05") } });
    if (phone) {
      const g = await db.guardian.create({ data: { schoolId: S, name: "G", phone } });
      await db.studentGuardian.create({ data: { studentId: s.id, guardianId: g.id, relation: "FATHER", isPrimary: primary } });
    }
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId: cls.id, sectionId: id.section, roll: n } })).id;
  };
  id.rahim = await student("রহিম", "01711000001");
  id.karim = await student("করিম", "01811000002", false); // only guardian, not marked primary
  id.nophone = await student("ফোনহীন", null);
  id.long = await student("দীর্ঘ", "01911000003");
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.smsMessage.deleteMany({ where });
  await db.attendance.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.result.deleteMany({ where });
  await db.resultBatch.deleteMany({ where });
  await db.paymentAllocation.deleteMany({ where: { payment: where } });
  await db.payment.deleteMany({ where });
  await db.enrollment.deleteMany({ where });
  await db.studentGuardian.deleteMany({ where: { student: where } });
  await db.guardian.deleteMany({ where });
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("absence SMS", () => {
  it("new absentees: the school's Bangla template, primary (or only) guardian, waits 10 minutes", async () => {
    const r = await absenceSms(sdb(), school, { date: TODAY, nowAbsent: [id.rahim, id.karim, id.nophone], noLongerAbsent: [] }, NOW);
    expect(r).toMatchObject({ status: "queued", queued: 2, noPhone: 1 });
    const m = await msgs();
    expect(m.map((x) => [x.to, x.purpose, x.status, x.refKey])).toEqual([
      ["01711000001", "ABSENT", "QUEUED", `absent:${id.rahim}:${TODAY}`],
      ["01811000002", "ABSENT", "QUEUED", `absent:${id.karim}:${TODAY}`],
    ]);
    expect(m[0].body).toBe("প্রিয় অভিভাবক, আজ ১২ নভেম্বর তারিখে রহিম (ষষ্ঠ শ্রেণি-ক) অনুপস্থিত। - ডেমো বিদ্যালয়");
    expect(m[0].sendAfter).toEqual(new Date(NOW.getTime() + 10 * 60_000));
    expect(await balance()).toBe(100 - m.reduce((t, x) => t + x.credits, 0));
  });

  it("saved again: no second SMS; marked present again: taken back, credits returned", async () => {
    expect(await absenceSms(sdb(), school, { date: TODAY, nowAbsent: [id.rahim], noLongerAbsent: [] }, NOW)).toEqual({ status: "nothing" });
    const before = await balance();
    await absenceSms(sdb(), school, { date: TODAY, nowAbsent: [], noLongerAbsent: [id.karim] }, NOW);
    const m = await msgs();
    expect(m.map((x) => x.status)).toEqual(["QUEUED", "CANCELLED"]);
    expect(await balance()).toBe(before + 2);
    // absent again after all: a fresh one
    expect(await absenceSms(sdb(), school, { date: TODAY, nowAbsent: [id.karim], noLongerAbsent: [] }, NOW)).toMatchObject({ status: "queued", queued: 1 });
  });

  it("switched off: nothing", async () => {
    await setting({ smsOnAbsent: false });
    expect(await absenceSms(sdb(), school, { date: "2026-11-13", nowAbsent: [id.rahim], noLongerAbsent: [] }, NOW)).toEqual({ status: "off" });
    await setting({ smsOnAbsent: true });
  });
});

describe("absent many days in a row (T5.8a)", () => {
  // school days Mon–Thu, Sat, Sun; Friday 2026-11-20 is not there (a holiday: neither counts nor breaks)
  const days = ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-21", "2026-11-22"];
  const mark = (date: string, status: "ABSENT" | "PRESENT" = "ABSENT") =>
    db.attendance.upsert({ where: { enrollmentId_date: { enrollmentId: id.long, date: dateOnly(date) } }, create: { schoolId: S, enrollmentId: id.long, date: dateOnly(date), status, takenById: actor }, update: { status } });
  const day = (date: string) => absenceSms(sdb(), school, { date, nowAbsent: [id.long], noLongerAbsent: [] }, new Date(`${date}T04:00:00Z`));
  const mine = () => db.smsMessage.findMany({ where: { schoolId: S, to: "01911000003", status: { not: "CANCELLED" } }, orderBy: { id: "asc" }, select: { body: true, refKey: true } });

  it("daily SMS up to day 6, one notice on day 7, nothing after; the dashboard lists them", async () => {
    await mark("2026-11-13", "PRESENT");
    for (const d of days.slice(0, 6)) {
      await mark(d);
      expect(await day(d)).toMatchObject({ status: "queued", queued: 1 });
    }
    await mark(days[6]);
    expect(await day(days[6])).toMatchObject({ status: "queued", queued: 1 });
    const m = await mine();
    expect(m).toHaveLength(7);
    expect(m.at(-1)).toEqual({ refKey: `absent-streak:${id.long}:2026-11-14`, body: "প্রিয় অভিভাবক, দীর্ঘ (ষষ্ঠ শ্রেণি-ক) টানা ৭ দিন বিদ্যালয়ে অনুপস্থিত। অনুগ্রহ করে দ্রুত বিদ্যালয়ে যোগাযোগ করুন। - ডেমো বিদ্যালয়" });
    await mark(days[7]);
    expect(await day(days[7])).toEqual({ status: "queued", queued: 0, noPhone: 0, sendAfter: null, stopped: 1 });
    expect(await mine()).toHaveLength(7);
    const list = await longAbsentees(sdb(), { id: actor, roles: ["ADMIN"] }, days[7]);
    expect(list.limit).toBe(7);
    expect(list.rows.map((r) => [r.id, r.days, r.since, r.phone])).toEqual([[id.long, 8, "2026-11-14", "01911000003"]]);
  });

  it("the limit comes from the settings; coming back ends the streak", async () => {
    await setting({ absentStreakDays: 10 });
    expect((await longAbsentees(sdb(), { id: actor, roles: ["ADMIN"] }, days[7])).rows).toEqual([]);
    await setting({ absentStreakDays: 7 });
    await mark("2026-11-23", "PRESENT");
    expect((await longAbsentees(sdb(), { id: actor, roles: ["ADMIN"] }, "2026-11-23")).rows).toEqual([]);
  });
});

describe("receipt SMS", () => {
  it("amount in Bangla digits and the receipt number; not twice; not for a voided receipt", async () => {
    const p = await db.payment.create({ data: { schoolId: S, receiptNo: "R-2026-00007", enrollmentId: id.rahim, amount: "1500.00", method: "CASH", paidAt: NOW, collectedById: actor } });
    expect(await receiptSms(sdb(), school, p.id)).toMatchObject({ status: "queued", queued: 1 });
    const m = (await msgs()).at(-1)!;
    expect([m.body, m.purpose, m.sendAfter]).toEqual(["রহিম-এর ১,৫০০ টাকা গৃহীত হয়েছে। রসিদ নং R-2026-00007। - ডেমো বিদ্যালয়", "RECEIPT", null]);
    expect(await receiptSms(sdb(), school, p.id)).toEqual({ status: "nothing" });
    const v = await db.payment.create({ data: { schoolId: S, receiptNo: "R-2026-00008", enrollmentId: id.rahim, amount: "10", method: "CASH", paidAt: NOW, collectedById: actor, status: "VOID" } });
    expect(await receiptSms(sdb(), school, v.id)).toEqual({ status: "nothing" });
  });

  it("not enough credits: nothing queued, the page is told", async () => {
    const b = await balance();
    await setting({ smsCreditBalance: 0 });
    const p = await db.payment.create({ data: { schoolId: S, receiptNo: "R-2026-00009", enrollmentId: id.karim, amount: "200", method: "CASH", paidAt: NOW, collectedById: actor } });
    expect(await receiptSms(sdb(), school, p.id)).toMatchObject({ status: "credits", balance: 0 });
    await setting({ smsCreditBalance: b });
  });
});

describe("result SMS", () => {
  const batch = async (publishedAt: Date | null) => {
    const b = await db.resultBatch.create({ data: { schoolId: S, sessionId: id.session, classId: id.class, kind: "FINAL", status: publishedAt ? "PUBLISHED" : "PROCESSED", publishedAt } });
    const row = (enrollmentId: number, gpa: string, letter: string, pos: number | null) =>
      db.result.create({ data: { schoolId: S, batchId: b.id, enrollmentId, totalMarks: "500", gpa, letterGrade: letter, isPassed: letter !== "F", meritPosition: pos, details: {} } });
    await row(id.rahim, "4.5", "A", 1);
    await row(id.karim, "0", "F", null);
    await row(id.nophone, "3", "A-", 2);
    return b.id;
  };

  it("published now: GPA and position to every guardian, at once", async () => {
    const b = await batch(new Date(NOW.getTime() - 60_000));
    expect(await resultSms(sdb(), school, b, NOW)).toMatchObject({ status: "queued", queued: 2, noPhone: 1, sendAfter: null });
    const m = (await msgs()).filter((x) => x.purpose === "RESULT");
    expect(m.map((x) => x.body)).toEqual([
      "বার্ষিক ফলাফল: রহিম GPA ৪.৫০ (A), মেধাক্রম ১। - ডেমো বিদ্যালয়",
      "বার্ষিক ফলাফল: করিম GPA ০.০০ (F), মেধাক্রম —। - ডেমো বিদ্যালয়",
    ]);
    // "send to the rest" right after: nobody twice
    expect(await resultSms(sdb(), school, b, NOW)).toEqual({ status: "nothing" });
    expect(await resultSmsSummary(sdb(), b)).toMatchObject({ on: true, queued: 2, total: 2 });
  });

  it("scheduled: waits for the time, moves with it, taken back when unpublished", async () => {
    const at = new Date(NOW.getTime() + 3 * 3600_000);
    const b = await batch(at);
    await resultSms(sdb(), school, b, NOW);
    const mine = () => db.smsMessage.findMany({ where: { schoolId: S, refKey: { startsWith: `result:${b}:` } }, select: { status: true, sendAfter: true } });
    expect((await mine()).map((x) => x.sendAfter)).toEqual([at, at]);
    const later = new Date(at.getTime() + 3600_000);
    expect(await moveResultSms(sdb(), b, later)).toBe(2);
    expect((await mine()).map((x) => x.sendAfter)).toEqual([later, later]);
    const before = await balance();
    expect(await cancelResultSms(sdb(), S, b)).toBe(2);
    expect((await mine()).map((x) => x.status)).toEqual(["CANCELLED", "CANCELLED"]);
    expect(await balance()).toBeGreaterThan(before);
    // published again later: queued afresh
    expect(await resultSms(sdb(), school, b, NOW)).toMatchObject({ status: "queued", queued: 2 });
  });

  it("not published (or unpublished): nothing", async () => {
    const b = await batch(null);
    expect(await resultSms(sdb(), school, b, NOW)).toEqual({ status: "nothing" });
  });
});
