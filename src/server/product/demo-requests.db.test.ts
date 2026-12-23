// npm run test:db — the product website: the super admin's price and contact (saved, shown at
// once, logged), and "free demo" requests (saved, an SMS to the alert number, a flood refused,
// followed up with a status and a note, logged).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createDemoRequest, listDemoRequests, newDemoRequests, updateDemoRequest } from "./demo-requests";
import { getProductSite, productSiteSetting, saveProductSite } from "./product-site";
import { DEMO_REQUESTS_PER_IP_HOUR, PRODUCT_SITE_DEFAULT } from "./product-site-schema";

const run = Date.now().toString(36);
const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
let actor: number;
let keptSite: Awaited<ReturnType<typeof productSiteSetting>> | null = null;
let keptAlert: string | null | undefined;
const sent: { to: string; body: string }[] = [];
const send = async (m: { to: string; body: string }) => {
  sent.push(m);
  return { ok: true as const, providerConfigId: null, costPaisa: null, externalId: null };
};
const input = { name: "রহিম উদ্দিন", school: `টেস্ট স্কুল ${run}`, district: "জামালপুর", students: 450, phone: "01711223344", message: null };

beforeAll(async () => {
  actor = (await db.user.create({ data: { email: `pd-${run}@x.test` } })).id;
  const row = await db.platformSetting.findUnique({ where: { id: 1 }, select: { alertPhone: true } });
  if (row) {
    keptSite = await productSiteSetting();
    keptAlert = row.alertPhone;
  }
  await db.platformSetting.upsert({ where: { id: 1 }, update: { alertPhone: "01799999999" }, create: { id: 1, alertPhone: "01799999999" } });
});
afterAll(async () => {
  await saveProductSite(keptSite ?? PRODUCT_SITE_DEFAULT, actor); // as it was (no row before: the defaults)
  await db.platformSetting.update({ where: { id: 1 }, data: { alertPhone: keptAlert ?? null } });
  await db.demoRequest.deleteMany({ where: { school: { contains: run } } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("product website settings", () => {
  it("saved and shown at once; logged", async () => {
    await saveProductSite({ ...PRODUCT_SITE_DEFAULT, pricePerStudent: 7, yearFreeMonths: 2 }, actor);
    expect(await getProductSite()).toMatchObject({ pricePerStudent: 7, yearFreeMonths: 2 });
    expect(await db.auditLog.count({ where: { userId: actor, entity: "PlatformSetting" } })).toBe(1);
  });

  it("the offer pop-up: heading, words and last day kept as typed (the day stays the same day)", async () => {
    const offer = { offerOn: true, offerTitle: "ডিসেম্বর অফার", offerBody: "সেটআপ ফ্রি", offerEndsAt: "2026-12-31" };
    await saveProductSite({ ...PRODUCT_SITE_DEFAULT, ...offer }, actor);
    expect(await productSiteSetting()).toMatchObject(offer);
    await saveProductSite({ ...PRODUCT_SITE_DEFAULT, offerOn: false }, actor);
    expect(await productSiteSetting()).toMatchObject({ offerOn: false, offerTitle: null, offerEndsAt: null });
  });
});

describe("free demo requests", () => {
  it("saved; the super admin gets an SMS; a flood from one address is refused", async () => {
    const r = await createDemoRequest(input, ip, new Date(), { send: send as never });
    expect(r).toMatchObject({ ok: true, alerted: true });
    expect(sent.at(-1)?.to).toBe("01799999999");
    expect(sent.at(-1)?.body).toContain(input.school);
    for (let i = 1; i < DEMO_REQUESTS_PER_IP_HOUR; i++) await createDemoRequest(input, ip, new Date(), { send: send as never });
    expect(await createDemoRequest(input, ip, new Date(), { send: send as never })).toEqual({ ok: false, error: "tooMany" });
    expect(await db.demoRequest.count({ where: { school: input.school } })).toBe(DEMO_REQUESTS_PER_IP_HOUR);
  });

  it("kept even when the SMS can't go", async () => {
    const r = await createDemoRequest({ ...input, school: `${input.school} দুই` }, null, new Date(), { send: (async () => { throw new Error("down"); }) as never });
    expect(r).toMatchObject({ ok: true, alerted: false });
  });

  it("followed up: status and note, listed by status, logged", async () => {
    const one = await db.demoRequest.findFirstOrThrow({ where: { school: input.school }, select: { id: true } });
    expect(await newDemoRequests()).toBeGreaterThanOrEqual(DEMO_REQUESTS_PER_IP_HOUR + 1);
    expect(await updateDemoRequest(one.id, "CONTACTED", "বৃহস্পতিবার ডেমো", actor)).toBe(true);
    const contacted = await listDemoRequests({ status: "CONTACTED" });
    expect(contacted.rows.find((x) => x.id === one.id)).toMatchObject({ status: "CONTACTED", note: "বৃহস্পতিবার ডেমো" });
    expect(contacted.counts.CONTACTED).toBeGreaterThanOrEqual(1);
    expect(await updateDemoRequest(999999999, "WON", null, actor)).toBe(false);
    expect(await db.auditLog.count({ where: { userId: actor, entity: "DemoRequest" } })).toBe(1);
  });
});
