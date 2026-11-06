// npm run test:db — SMS money (T5.7a): the monthly report adds up per school, selling credits
// changes the balance and its history together, packages switch on and off. The credit price
// is put back afterwards.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { parseSellForm } from "./sms-report-schema";
import { listPackages, monthOf, savePackage, sellCredits, setPackageActive, smsMoneyReport, saveCreditPrice } from "./sms-report";

const run = Date.now().toString(36);
let school: number;
let actor: number;
let keptPrice = 40;
const month = "2031-03"; // a month no other data lives in
const at = new Date("2031-03-10T06:00:00Z");
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

beforeAll(async () => {
  school = (await db.school.create({ data: { code: `mon-${run}`, nameBn: "মানি", nameEn: "Money", levels: ["PRIMARY"] } })).id;
  await db.schoolSetting.create({ data: { schoolId: school, smsCreditBalance: 100, weeklyHolidays: [5] } });
  actor = (await db.user.create({ data: { email: `mon-${run}@x.test` } })).id;
  keptPrice = (await db.platformSetting.findUnique({ where: { id: 1 }, select: { creditPricePaisa: true } }))?.creditPricePaisa ?? 40;
  const msg = (o: object) => ({ schoolId: school, to: "01712000001", body: "x", purpose: "BULK" as const, ...o });
  await db.smsMessage.createMany({
    data: [
      msg({ parts: 2, credits: 2, status: "SENT", driver: "MOBILE_GATEWAY", costPaisa: 20, sentAt: at }),
      msg({ parts: 1, credits: 1, status: "DELIVERED", driver: "MOBILE_GATEWAY", costPaisa: 10, sentAt: at }),
      msg({ parts: 3, credits: 3, status: "SENT", driver: "PROVIDER_API", costPaisa: 75, sentAt: at }),
      msg({ parts: 5, credits: 0, status: "FAILED", driver: "PROVIDER_API", createdAt: at }), // refunded: not earned
      msg({ parts: 1, credits: 1, status: "FAILED", driver: "PROVIDER_API", costPaisa: 25, sentAt: at, createdAt: at }), // went out, never arrived (T5.5): earned and cost
      msg({ parts: 4, credits: 4, status: "SENT", driver: "PROVIDER_API", costPaisa: 100, sentAt: new Date("2031-04-01T00:30:00Z") }), // 1 April in Dhaka
    ],
  });
});

afterAll(async () => {
  await db.smsMessage.deleteMany({ where: { schoolId: school } });
  await db.smsCreditTransaction.deleteMany({ where: { schoolId: school } });
  await db.smsCreditPackage.deleteMany({ where: { name: { startsWith: `t-${run}` } } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.platformSetting.updateMany({ where: { id: 1 }, data: { creditPricePaisa: keptPrice } });
  await db.schoolSetting.deleteMany({ where: { schoolId: school } });
  await db.school.delete({ where: { id: school } });
  if (actor) await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("SMS money", () => {
  it("the month's report: parts, earned at the credit price, cost by driver, profit", async () => {
    await saveCreditPrice(50, actor);
    const r = await smsMoneyReport(month);
    const row = r.rows.find((x) => x.schoolId === school)!;
    expect(row).toMatchObject({ parts: 7, phoneParts: 3, providerParts: 4, earned: 350, phoneCost: 30, providerCost: 100, cost: 130, profit: 220, failed: 2 });
    expect(r.price).toBe(50);
    expect((await smsMoneyReport("2031-04")).rows.find((x) => x.schoolId === school)).toMatchObject({ parts: 4, earned: 200 });
    expect(monthOf(at)).toBe(month);
  });

  it("selling credits: a package or custom; a correction needs a note and never goes below 0", async () => {
    await savePackage({ name: `t-${run}-1000`, credits: 1000, pricePaisa: 40000 }, actor);
    const pk = (await listPackages()).find((p) => p.name === `t-${run}-1000`)!;
    const sell = parseSellForm(form({ package: String(pk.id), note: "bKash" }), await listPackages(true));
    if (!sell.ok) throw new Error("form");
    expect(await sellCredits(school, sell.data, actor)).toEqual({ ok: true, balance: 1100 });
    expect(parseSellForm(form({ package: "custom", credits: "-50", amount: "0", note: "" }), [])).toMatchObject({ ok: false, errors: { note: "reason" } });
    const fix = parseSellForm(form({ package: "custom", credits: "-5000", amount: "0", note: "ভুল" }), []);
    if (!fix.ok) throw new Error("form");
    expect(await sellCredits(school, fix.data, actor)).toEqual({ ok: false, error: "below" });
    const tx = await db.smsCreditTransaction.findMany({ where: { schoolId: school } });
    expect(tx.map((t) => [t.type, t.credits, t.amount?.toString()])).toEqual([["PURCHASE", 1000, "400"]]);

    await setPackageActive(pk.id, false, actor);
    expect((await listPackages(true)).some((p) => p.id === pk.id)).toBe(false);
    expect(parseSellForm(form({ package: String(pk.id) }), await listPackages(true))).toMatchObject({ ok: false, errors: { package: "package" } });
  });
});
