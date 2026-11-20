// npm run test:db — bulk SMS (T5.9): each group's people, the filled-in texts, the preview's
// numbers, send = what the preview said (or nothing), never twice, due reminders once a day.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { previewBulk, sendBulk, type SmsSchool } from "./bulk";
import type { BulkInput } from "./bulk-schema";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
let school: SmsSchool;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const NOW = new Date("2026-11-12T04:00:00Z");
const T1 = "tokenAAAAAA1";
const T2 = "tokenBBBBBB2";
const input = (o: Partial<BulkInput>): BulkInput => ({ group: "ALL", classId: null, sectionId: null, body: "x", withLeft: false, ...o });
const balance = async () => (await db.schoolSetting.findUniqueOrThrow({ where: { schoolId: S } })).smsCreditBalance;

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `BS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `bs-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `bs-${run}`, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `bs-${run}@x.test`, adminPhone: "",
    }),
    actor,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  school = { id: S, nameBn: "ডেমো বিদ্যালয়", nameEn: "Demo School" };
  await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 50 } });
  await db.academicSession.deleteMany({ where: { schoolId: S } });
  id.session = (await db.academicSession.create({ data: { schoolId: S, name: "2026", type: "SCHOOL", isCurrent: true, startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31") } })).id;
  id.six = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 9 } })).id;
  id.seven = (await db.schoolClass.findFirstOrThrow({ where: { schoolId: S, order: 10 } })).id;
  id.sixA = (await db.section.create({ data: { schoolId: S, classId: id.six, name: "ক" } })).id;
  id.sevenA = (await db.section.create({ data: { schoolId: S, classId: id.seven, name: "ক" } })).id;
  id.fee = (await db.feeType.findFirstOrThrow({ where: { schoolId: S } })).id;
  const guardian = async (phone: string) => (await db.guardian.create({ data: { schoolId: S, name: "G", phone } })).id;
  const shared = await guardian("01711000001"); // two brothers, one father
  let n = 0;
  const student = async (nameBn: string, classId: number, sectionId: number, g: number | null, status: "ACTIVE" | "LEFT" = "ACTIVE") => {
    n++;
    const s = await db.student.create({ data: { schoolId: S, studentCode: `2026-${n}`, nameBn, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-05"), status } });
    if (g) await db.studentGuardian.create({ data: { studentId: s.id, guardianId: g, relation: "FATHER", isPrimary: true } });
    return (await db.enrollment.create({ data: { schoolId: S, studentId: s.id, sessionId: id.session, classId, sectionId, roll: n, status: status === "LEFT" ? "LEFT" : "ACTIVE" } })).id;
  };
  id.rahim = await student("রহিম", id.six, id.sixA, shared);
  id.karim = await student("করিম", id.seven, id.sevenA, shared);
  id.nophone = await student("ফোনহীন", id.six, id.sixA, null);
  id.left = await student("চলে যাওয়া", id.six, id.sixA, await guardian("01811000004"), "LEFT");
  const invoice = (enrollmentId: number, amount: string, month: number) =>
    db.invoice.create({ data: { schoolId: S, enrollmentId, sessionId: id.session, feeTypeId: id.fee, title: `মাস ${month}`, periodYear: 2026, periodMonth: month, dueDate: new Date(`2026-${String(month).padStart(2, "0")}-10`), totalAmount: amount, lines: { create: [{ type: "FEE", description: "fee", amount }] } } });
  await invoice(id.rahim, "800", 9);
  await invoice(id.rahim, "800", 10);
  await invoice(id.left, "500", 9);
  await db.staff.updateMany({ where: { schoolId: S }, data: { phone: "01911000009", nameBn: "প্রধান শিক্ষক" } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.invoice.deleteMany({ where });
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

describe("bulk SMS", () => {
  it("whole school: studying students' guardians, one text per student; the same plain text to one number once", async () => {
    const p = await previewBulk(sdb(), school, input({ body: "প্রিয় অভিভাবক, {student_name} ({class}) কাল ছুটি। - {school_name}" }), T1, NOW);
    expect(p).toMatchObject({ people: 3, noPhone: 1, messages: 2, duplicates: 0, already: 0, balance: 50 });
    expect(p.samples).toEqual(["প্রিয় অভিভাবক, রহিম (ষষ্ঠ শ্রেণি-ক) কাল ছুটি। - ডেমো বিদ্যালয়", "প্রিয় অভিভাবক, করিম (সপ্তম শ্রেণি-ক) কাল ছুটি। - ডেমো বিদ্যালয়"]);
    expect(await previewBulk(sdb(), school, input({ body: "কাল ছুটি।" }), T1, NOW)).toMatchObject({ messages: 1, duplicates: 1 });
    expect(await previewBulk(sdb(), school, input({ group: "CLASS", classId: id.seven, body: "x" }), T1, NOW)).toMatchObject({ people: 1, messages: 1 });
    expect(await previewBulk(sdb(), school, input({ group: "SECTION", sectionId: id.sixA, body: "x" }), T1, NOW)).toMatchObject({ people: 2, messages: 1, noPhone: 1 });
  });

  it("send: only what the preview said; a second click sends nothing more; audited", async () => {
    const i = input({ group: "SECTION", sectionId: id.sixA, body: "{student_name}: পরীক্ষা ১৫ তারিখে।" });
    const p = await previewBulk(sdb(), school, i, T1, NOW);
    expect(await sendBulk(sdb(), school, i, T1, p.credits + 1, actor, NOW)).toMatchObject({ ok: false, error: "changed" });
    expect(await sendBulk(sdb(), school, i, T1, p.credits, actor, NOW)).toEqual({ ok: true, queued: 1, credits: p.credits, balance: 50 - p.credits });
    expect(await sendBulk(sdb(), school, i, T1, 0, actor, NOW)).toEqual({ ok: false, error: "nothing" });
    const m = await db.smsMessage.findMany({ where: { schoolId: S }, select: { purpose: true, refKey: true, body: true } });
    expect(m).toEqual([{ purpose: "BULK", refKey: `bulk:${T1}:0`, body: "রহিম: পরীক্ষা ১৫ তারিখে।" }]);
    expect(await db.auditLog.count({ where: { schoolId: S, action: "BULK_SMS", entityId: T1 } })).toBe(1);
  });

  it("dues: amount and months; students who left only when asked; once a day whoever sends", async () => {
    const i = input({ group: "DUES", body: "{student_name}-এর {months} মাসের বকেয়া {amount} টাকা।" });
    const p = await previewBulk(sdb(), school, i, T2, NOW);
    expect(p).toMatchObject({ people: 1, messages: 1 });
    expect(p.samples).toEqual(["রহিম-এর ২ মাসের বকেয়া ১,৬০০ টাকা।"]);
    expect(await previewBulk(sdb(), school, { ...i, withLeft: true }, T2, NOW)).toMatchObject({ people: 2, messages: 2 });
    expect(await sendBulk(sdb(), school, i, T2, p.credits, actor, NOW)).toMatchObject({ ok: true, queued: 1 });
    // another admin, another token, the same day: rahim's reminder is not sent again
    expect(await previewBulk(sdb(), school, i, "tokenCCCCCC3", NOW)).toMatchObject({ people: 1, messages: 0, already: 1 });
    expect((await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, purpose: "DUE_REMINDER" } })).refKey).toBe(`due:${id.rahim}:2026-11-12`);
  });

  it("staff: their own numbers and {name}; not enough credits: nothing queued", async () => {
    const i = input({ group: "STAFF", body: "প্রিয় {name}, কাল সভা।" });
    const p = await previewBulk(sdb(), school, i, "tokenDDDDDD4", NOW);
    expect(p).toMatchObject({ people: 1, messages: 1, samples: ["প্রিয় প্রধান শিক্ষক, কাল সভা।"] });
    const b = await balance();
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: 0 } });
    expect(await sendBulk(sdb(), school, i, "tokenDDDDDD4", p.credits, actor, NOW)).toEqual({ ok: false, error: "credits", needed: p.credits, balance: 0 });
    await db.schoolSetting.update({ where: { schoolId: S }, data: { smsCreditBalance: b } });
  });
});
