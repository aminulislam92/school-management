// npm run test:db — SMS credits to zero (super admin): the balance goes to 0 through one
// correction row, waiting SMS are cancelled with no credits given back, SMS already going out
// are left alone, the history stays, a school at 0 gets nothing, demo schools are refused and
// never picked for "all".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { zeroPreview, zeroSchoolCredits, zeroTargets, ZERO_NOTE } from "./sms-zero";

const run = Date.now().toString(36);
let actor: number;
let real: number;
let empty: number;
let demo: number;

const school = async (code: string, balance: number, isDemo = false) => {
  const id = (await db.school.create({ data: { code: `${code}-${run}`, nameBn: "শূন্য", nameEn: "Zero", levels: ["PRIMARY"], isDemo } })).id;
  await db.schoolSetting.create({ data: { schoolId: id, smsCreditBalance: balance, weeklyHolidays: [5] } });
  return id;
};
const msg = (schoolId: number, status: "QUEUED" | "SENDING" | "SENT", credits: number) =>
  ({ schoolId, to: "01712000001", body: "x", purpose: "BULK" as const, parts: credits, credits, status });

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `zero-${run}@x.test` } })).id;
  real = await school("zr", 120);
  empty = await school("ze", 0);
  demo = await school("zd", 50, true);
  await db.smsCreditTransaction.create({ data: { schoolId: real, type: "PURCHASE", credits: 130, amount: "52" } });
  await db.smsMessage.createMany({
    data: [msg(real, "QUEUED", 2), msg(real, "QUEUED", 1), msg(real, "SENDING", 3), msg(real, "SENT", 4), msg(demo, "QUEUED", 1)],
  });
});

afterAll(async () => {
  const where = { schoolId: { in: [real, empty, demo] } };
  await db.smsMessage.deleteMany({ where });
  await db.smsCreditTransaction.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.deleteMany({ where: { id: { in: [real, empty, demo] } } });
  if (actor) await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("SMS credits to zero", () => {
  it("shows what it would do", async () => {
    expect(await zeroPreview(real)).toEqual({ schools: 1, credits: 120, queued: 2, sending: 1 });
    expect(await zeroPreview(demo)).toEqual({ schools: 0, credits: 0, queued: 0, sending: 0 }); // demo: never counted
  });

  it("'all' picks real schools with something to zero, never a demo school", async () => {
    const ids = await zeroTargets();
    expect(ids).toContain(real);
    expect(ids).not.toContain(empty);
    expect(ids).not.toContain(demo);
  });

  it("one school: balance 0 by one correction, waiting SMS cancelled without a refund, the rest kept", async () => {
    expect(await zeroSchoolCredits(real, actor)).toEqual({ ok: true, result: { schoolId: real, took: 120, cancelled: 2 } });
    expect((await db.schoolSetting.findUnique({ where: { schoolId: real } }))?.smsCreditBalance).toBe(0);

    const tx = await db.smsCreditTransaction.findMany({ where: { schoolId: real }, orderBy: { id: "asc" } });
    expect(tx.map((t) => [t.type, t.credits, t.note])).toEqual([["PURCHASE", 130, null], ["ADJUSTMENT", -120, ZERO_NOTE]]);

    const msgs = await db.smsMessage.findMany({ where: { schoolId: real }, orderBy: { id: "asc" } });
    expect(msgs.map((m) => [m.status, m.credits])).toEqual([["CANCELLED", 0], ["CANCELLED", 0], ["SENDING", 3], ["SENT", 4]]);

    const log = await db.auditLog.findMany({ where: { schoolId: real, action: "SMS_CREDITS_ZERO" } });
    expect(log).toHaveLength(1);
    expect(log[0].userId).toBe(actor);

    // again: nothing left, no new row, no new audit line
    expect(await zeroSchoolCredits(real, actor)).toEqual({ ok: true, result: { schoolId: real, took: 0, cancelled: 0 } });
    expect(await db.smsCreditTransaction.count({ where: { schoolId: real } })).toBe(2);
    expect(await db.auditLog.count({ where: { schoolId: real, action: "SMS_CREDITS_ZERO" } })).toBe(1);
  });

  it("a school already at 0 gets no row; a demo school is refused and untouched", async () => {
    expect(await zeroSchoolCredits(empty, actor)).toEqual({ ok: true, result: { schoolId: empty, took: 0, cancelled: 0 } });
    expect(await db.smsCreditTransaction.count({ where: { schoolId: empty } })).toBe(0);

    expect(await zeroSchoolCredits(demo, actor)).toEqual({ ok: false, error: "demo" });
    expect((await db.schoolSetting.findUnique({ where: { schoolId: demo } }))?.smsCreditBalance).toBe(50);
    expect((await db.smsMessage.findFirst({ where: { schoolId: demo } }))?.status).toBe("QUEUED");
    expect(await zeroSchoolCredits(999_999_999, actor)).toEqual({ ok: false, error: "notFound" });
  });
});
