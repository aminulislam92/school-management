// npm run test:db — SMS credits month by month, low-credit list and reminders (T6.3).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { lowCreditSchools } from "@/server/super/sms-report";
import { lowCreditKey, runLowCreditReminders } from "./low-credit-job";
import { changeCredits, enqueueSms, refundSms } from "./queue";
import { creditUsage, LOW_CREDITS } from "./usage";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let planId: number;
const sdb = () => forSchool(S);
const NOW = new Date(); // this month's numbers
const ym = (d: Date) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Dhaka" }).format(d).slice(0, 7);

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `CU ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: ["attendance", "fees", "exams", "sms", "portal", "routine", "certificates"] } })).id;
  actor = (await db.user.create({ data: { email: `cu-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `cu-${run}`, nameBn: "ক্রেডিট স্কুল", nameEn: "Credit", eiin: "", board: "", levels: ["SECONDARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `cu-${run}@school.test`, adminPhone: "01811112222",
    }),
    actor, new Date(),
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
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
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("credit usage", () => {
  it("a new school with no credits is on the low list and its admin is reminded once", async () => {
    expect((await lowCreditSchools(NOW)).find((s) => s.id === S)).toMatchObject({ balance: 0, lastPurchase: null, used30: 0 });
    // at noon Dhaka, so it goes now
    const noon = new Date(`${NOW.toISOString().slice(0, 10)}T06:00:00Z`);
    expect(await runLowCreditReminders(noon, { only: [S] })).toEqual({ low: 1, reminded: 1 });
    const m = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S } });
    expect(m).toMatchObject({ to: "01811112222", credits: 0, purpose: "SYSTEM", refKey: lowCreditKey(0, "01811112222"), sendAfter: null });
    expect(m.body).toContain("ক্রেডিট শেষ");
    expect((await runLowCreditReminders(noon, { only: [S] })).reminded).toBe(0);
    await db.smsMessage.deleteMany({ where: { schoolId: S } });
  });

  it("bought, used by kind, refunds and corrections, this month", async () => {
    await changeCredits(sdb(), S, 100, "PURCHASE", "pack", "40.00");
    const q = await enqueueSms(sdb(), S, [{ to: "01711111111", body: "a" }, { to: "01711111112", body: "b" }], "ABSENT");
    await enqueueSms(sdb(), S, [{ to: "01711111113", body: "c" }], "RECEIPT");
    expect(q.ok).toBe(true);
    const absent = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, purpose: "ABSENT" } });
    await refundSms(sdb(), S, absent.id);
    await changeCredits(sdb(), S, -5, "ADJUSTMENT", "correction");
    const [now, prev] = await creditUsage(sdb(), NOW, 2);
    expect(now).toEqual({ month: ym(NOW), bought: 100, paid: "40.00", used: 2, refunded: 1, adjusted: -5, byPurpose: { ABSENT: 1, RECEIPT: 1 }, messages: 2 });
    expect(prev).toMatchObject({ bought: 0, paid: "0.00", used: 0, messages: 0 });
  });

  it("enough credits: off the low list, no reminder", async () => {
    expect((await lowCreditSchools(NOW)).some((s) => s.id === S)).toBe(LOW_CREDITS > 93);
    expect((await runLowCreditReminders(NOW, { only: [S] })).low).toBe(0);
  });

  it("after a new purchase runs low again, it is reminded again", async () => {
    await changeCredits(sdb(), S, -60, "ADJUSTMENT", "down"); // 93 → 33
    const noon = new Date(`${NOW.toISOString().slice(0, 10)}T06:00:00Z`);
    const purchase = await db.smsCreditTransaction.findFirstOrThrow({ where: { schoolId: S, type: "PURCHASE" } });
    expect(await runLowCreditReminders(noon, { only: [S] })).toEqual({ low: 1, reminded: 1 });
    const m = await db.smsMessage.findFirstOrThrow({ where: { schoolId: S, refKey: { startsWith: "lowcredit:" } } });
    expect(m.refKey).toBe(lowCreditKey(purchase.id, "01811112222"));
    expect(m.body).toContain("৩৩");
  });

  it("a view-only school is not reminded (it can't send SMS anyway)", async () => {
    await db.smsMessage.deleteMany({ where: { schoolId: S, refKey: { startsWith: "lowcredit:" } } });
    await db.subscription.updateMany({ where: { schoolId: S }, data: { startsAt: new Date(Date.now() - 90 * 86_400_000), endsAt: new Date(Date.now() - 30 * 86_400_000) } });
    expect(await runLowCreditReminders(NOW, { only: [S] })).toEqual({ low: 0, reminded: 0 });
  });
});
