// npm run test:db — delivery reports from the provider (T5.5), through the real route:
// the token, the shapes, SENT → DELIVERED / FAILED, credits kept, repeats harmless.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET, POST } from "@/app/api/sms/webhook/[providerKey]/route";

const run = Date.now().toString(36);
const token = `tok_${run}_abcdefghijklmnop`;
let school: number;
let cfg: number;
let other: number;
const ids: Record<string, number> = {};
const ctx = (providerKey = "generic-http") => ({ params: Promise.resolve({ providerKey }) });
const url = (q: string) => `http://localhost/api/sms/webhook/generic-http?${q}`;

beforeAll(async () => {
  school = (await db.school.create({ data: { code: `dlr-${run}`, nameBn: "ডি", nameEn: "D", levels: ["PRIMARY"] } })).id;
  await db.schoolSetting.create({ data: { schoolId: school, smsCreditBalance: 10, weeklyHolidays: [5] } });
  // inactive, so the platform's real provider stays the active one
  cfg = (await db.smsProviderConfig.create({ data: { providerKey: "generic-http", apiKeyEnc: "", isActive: false, dlrToken: token } })).id;
  other = (await db.smsProviderConfig.create({ data: { providerKey: "generic-http", apiKeyEnc: "", isActive: false } })).id;
  const sent = new Date();
  for (const [k, ext, conf] of [["a", "m-a", cfg], ["b", "m-b", cfg], ["c", "m-c", cfg], ["d", "m-d", other]] as const) {
    ids[k] = (await db.smsMessage.create({ data: { schoolId: school, to: "01712000001", body: "x", parts: 2, credits: 2, purpose: "ABSENT", driver: "PROVIDER_API", providerConfigId: conf, externalId: ext, status: "SENT", sentAt: sent, costPaisa: 50 } })).id;
  }
});

afterAll(async () => {
  await db.smsMessage.deleteMany({ where: { schoolId: school } });
  await db.smsProviderConfig.deleteMany({ where: { id: { in: [cfg, other] } } });
  await db.schoolSetting.deleteMany({ where: { schoolId: school } });
  await db.school.delete({ where: { id: school } });
  await db.$disconnect();
});

const msg = (k: string) => db.smsMessage.findUniqueOrThrow({ where: { id: ids[k] }, select: { status: true, credits: true, deliveredAt: true, error: true, costPaisa: true } });

describe("provider delivery reports", () => {
  it("a wrong or missing token, or another provider key → 404", async () => {
    expect((await GET(new Request(url("msgid=m-a&status=DELIVRD")), ctx())).status).toBe(404);
    expect((await GET(new Request(url(`token=${token}x&msgid=m-a&status=DELIVRD`)), ctx())).status).toBe(404);
    expect((await GET(new Request(url(`token=${token}&msgid=m-a&status=DELIVRD`)), ctx("dev-log"))).status).toBe(404);
    expect((await msg("a")).status).toBe("SENT");
  });

  it("GET: delivered", async () => {
    const r = await GET(new Request(url(`token=${token}&msgid=m-a&status=DELIVRD`)), ctx());
    expect(await r.json()).toMatchObject({ ok: true, reports: 1, delivered: 1 });
    expect(await msg("a")).toMatchObject({ status: "DELIVERED", credits: 2 });
    expect((await msg("a")).deliveredAt).not.toBeNull();
  });

  it("POST JSON list: not delivered keeps the credits and the cost; pending and unknown ids do nothing", async () => {
    const body = JSON.stringify({ data: [{ message_id: "m-b", status: "UNDELIV", error: "Absent subscriber" }, { message_id: "m-c", status: "submitted" }, { message_id: "nope", status: "DELIVRD" }, { message_id: "m-d", status: "DELIVRD" }] });
    const r = await POST(new Request(url(`token=${token}`), { method: "POST", body, headers: { "content-type": "application/json" } }), ctx());
    expect(await r.json()).toMatchObject({ ok: true, reports: 4, delivered: 0, failed: 1, pending: 1, unknown: 2 });
    expect(await msg("b")).toMatchObject({ status: "FAILED", credits: 2, costPaisa: 50, error: "not delivered: UNDELIV (Absent subscriber)" });
    expect((await msg("c")).status).toBe("SENT");
    expect((await msg("d")).status).toBe("SENT"); // another provider account's message
  });

  it("a repeat or a late report changes nothing", async () => {
    const r = await POST(new Request(url(`token=${token}`), { method: "POST", body: "msgid=m-b&status=DELIVRD&x=1", headers: { "content-type": "application/x-www-form-urlencoded" } }), ctx());
    expect(await r.json()).toMatchObject({ unknown: 1 });
    expect((await msg("b")).status).toBe("FAILED");
    await GET(new Request(url(`token=${token}&msgid=m-a&status=failed`)), ctx());
    expect((await msg("a")).status).toBe("DELIVERED");
  });
});
