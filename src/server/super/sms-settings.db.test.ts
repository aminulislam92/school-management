// npm run test:db — the platform's SMS settings. These rows belong to no school; the test puts
// back what was there before.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { open } from "@/server/crypto/secret-box";
import { sendViaProvider } from "@/server/sms/drivers/provider-api";
import { smsRouting } from "@/server/sms/routing";
import { parseGatewayForm, parseProviderForm } from "./sms-schema";
import { saveGateway, saveProvider, saveRouting, sendTestSms, smsSettings } from "./sms-settings";
import { gatewayAccount } from "@/server/sms/drivers/gateway";

let actor: number;
let keptProviders: { id: number; isActive: boolean }[] = [];
let keptRouting: Awaited<ReturnType<typeof db.platformSetting.findUnique>> = null;
const created: number[] = [];

beforeAll(async () => {
  process.env.SECRET_BOX_KEY ||= randomBytes(32).toString("base64");
  actor = (await db.user.create({ data: { email: `smsset-${Date.now().toString(36)}@x.test` } })).id;
  keptProviders = await db.smsProviderConfig.findMany({ select: { id: true, isActive: true } });
  keptRouting = await db.platformSetting.findUnique({ where: { id: 1 } });
  await db.smsProviderConfig.updateMany({ data: { isActive: false } });
});

afterAll(async () => {
  const mine = await db.smsProviderConfig.findMany({ where: { id: { notIn: keptProviders.map((p) => p.id) } }, select: { id: true } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.smsProviderConfig.deleteMany({ where: { id: { in: [...created, ...mine.map((m) => m.id)] } } });
  for (const p of keptProviders) await db.smsProviderConfig.update({ where: { id: p.id }, data: { isActive: p.isActive } });
  if (keptRouting) await db.platformSetting.update({ where: { id: 1 }, data: { primarySmsDriver: keptRouting.primarySmsDriver, otpSmsDriver: keptRouting.otpSmsDriver, smsFallback: keptRouting.smsFallback, gatewayUrl: keptRouting.gatewayUrl, gatewayUser: keptRouting.gatewayUser, gatewayPassEnc: keptRouting.gatewayPassEnc, webhookKeyEnc: keptRouting.webhookKeyEnc, webhookToken: keptRouting.webhookToken } });
  else await db.platformSetting.deleteMany({ where: { id: 1 } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const URL_T = "https://sms.example.com/api?api_key={api_key}&senderid={sender_id}&number={to}&message={message}";

describe("platform SMS settings", () => {
  it("provider: key stored only encrypted, last four shown; blank key keeps the saved one; one active", async () => {
    const bad = parseProviderForm(form({ providerKey: "generic-http", apiUrl: "https://x.com/?n={to}", apiKey: "", cost: "abc" }));
    expect(bad).toMatchObject({ ok: false, errors: { cost: "cost" } });
    const p1 = parseProviderForm(form({ providerKey: "generic-http", apiUrl: "https://x.com/?n={to}", apiKey: "", cost: "০.২৫" }));
    if (!p1.ok) throw new Error("form");
    expect(await saveProvider(p1.data, actor)).toEqual({ ok: false, errors: { apiUrl: "placeholders", apiKey: "required" } });

    const p2 = parseProviderForm(form({ providerKey: "generic-http", apiUrl: URL_T, apiKey: "SECRET-key-9876", senderId: "8809601", cost: "0.30" }));
    if (!p2.ok) throw new Error("form");
    expect(await saveProvider(p2.data, actor)).toEqual({ ok: true });
    const row = await db.smsProviderConfig.findFirstOrThrow({ where: { isActive: true } });
    created.push(row.id);
    expect([row.apiKeyLast4, row.costPaisa, row.apiKeyEnc.includes("SECRET")]).toEqual(["9876", 30, false]);
    expect(open(row.apiKeyEnc)).toBe("SECRET-key-9876");

    const p3 = parseProviderForm(form({ providerKey: "generic-http", apiUrl: URL_T, apiKey: "", senderId: "SCHOOL", cost: "0.30" }));
    if (!p3.ok) throw new Error("form");
    await saveProvider(p3.data, actor);
    const again = await db.smsProviderConfig.findFirstOrThrow({ where: { isActive: true } });
    expect([again.id, again.senderId, open(again.apiKeyEnc)]).toEqual([row.id, "SCHOOL", "SECRET-key-9876"]);
    expect(await db.smsProviderConfig.count({ where: { isActive: true } })).toBe(1);
    const log = await db.auditLog.findFirstOrThrow({ where: { userId: actor, entity: "SmsProvider", action: "UPDATE" } });
    expect(JSON.stringify(log)).not.toContain("SECRET");
    expect((await smsSettings()).provider?.apiKeyLast4).toBe("9876");
  });

  it("sending through the provider: the right address; the key never in an error", async () => {
    const fetchImpl = vi.fn(async () => ({ status: 200, text: async () => '{"response_code":202,"message_id":"77"}' }));
    const r = await sendViaProvider({ id: 1, to: "01712345678", body: "রহিম অনুপস্থিত", parts: 1, purpose: "ABSENT" }, { fetchImpl });
    expect(r).toMatchObject({ ok: true, externalId: "77", costPaisa: 30 });
    const url = new URL((fetchImpl.mock.calls[0] as unknown as [string])[0]);
    expect([url.searchParams.get("api_key"), url.searchParams.get("number"), url.searchParams.get("message")]).toEqual(["SECRET-key-9876", "8801712345678", "রহিম অনুপস্থিত"]);
    const down = await sendViaProvider({ id: 1, to: "01712345678", body: "x", parts: 1, purpose: "ABSENT" }, { fetchImpl: async () => { throw new TypeError("fetch failed " + url.href); } });
    expect(down).toMatchObject({ ok: false, retry: true });
    expect(JSON.stringify(down)).not.toContain("SECRET");
  });

  it("dev provider prints instead of sending; refused in production; test SMS checks the number", async () => {
    const p = parseProviderForm(form({ providerKey: "dev-log", cost: "0" }));
    if (!p.ok) throw new Error("form");
    await saveProvider(p.data, actor);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await sendTestSms("+880 1712-345678", "পরীক্ষা", actor)).toEqual({ ok: true, parts: 1 });
    expect(log.mock.calls[0][0]).toContain("[DEV] SMS to 01712345678");
    log.mockRestore();
    expect(await sendTestSms("12345", "x", actor)).toEqual({ ok: false, error: "phone" });
    expect(await sendViaProvider({ id: 1, to: "01712345678", body: "x", parts: 1, purpose: "OTP" }, { env: "production" })).toMatchObject({ ok: false, retry: true });
  });

  it("routing: saved once for all schools", async () => {
    await saveRouting({ primary: "PROVIDER_API", otp: "MOBILE_GATEWAY", fallback: false }, actor);
    expect(await smsRouting()).toEqual({ primary: "PROVIDER_API", otp: "MOBILE_GATEWAY", fallback: false });
    await saveRouting({ primary: "MOBILE_GATEWAY", otp: "PROVIDER_API", fallback: true }, actor);
    expect(await smsRouting()).toEqual({ primary: "MOBILE_GATEWAY", otp: "PROVIDER_API", fallback: true });
  });

  it("gateway account: password and signing key only encrypted; a webhook address made once", async () => {
    expect(parseGatewayForm(form({ gatewayUrl: "http://example.com" }))).toMatchObject({ ok: false, errors: { gatewayUrl: "https" } });
    const empty = parseGatewayForm(form({ gatewayUrl: "" }));
    if (!empty.ok) throw new Error("form");
    expect(empty.data.url).toBe("https://api.sms-gate.app");
    const kept = await db.platformSetting.findUnique({ where: { id: 1 } });
    if (!kept?.gatewayPassEnc) expect(await saveGateway(empty.data, actor)).toMatchObject({ ok: false, errors: { gatewayUser: "required", gatewayPassword: "required" } });
    const g = parseGatewayForm(form({ gatewayUrl: "https://api.sms-gate.app/", gatewayUser: "ABCD12", gatewayPassword: "pass-word-1", signingKey: "sign-key" }));
    if (!g.ok) throw new Error("form");
    expect(await saveGateway(g.data, actor)).toEqual({ ok: true });
    const s1 = await db.platformSetting.findUniqueOrThrow({ where: { id: 1 } });
    expect([s1.gatewayUrl, s1.gatewayPassEnc?.includes("pass-word"), (s1.webhookToken ?? "").length >= 32]).toEqual(["https://api.sms-gate.app", false, true]);
    expect(await gatewayAccount()).toEqual({ url: "https://api.sms-gate.app", user: "ABCD12", pass: "pass-word-1" });
    const g2 = parseGatewayForm(form({ gatewayUrl: "https://gw.example.com", gatewayUser: "ABCD12" }));
    if (!g2.ok) throw new Error("form");
    await saveGateway(g2.data, actor);
    const s2 = await db.platformSetting.findUniqueOrThrow({ where: { id: 1 } });
    expect([s2.webhookToken, (await gatewayAccount())?.pass]).toEqual([s1.webhookToken, "pass-word-1"]); // same address, password kept
    const log = await db.auditLog.findMany({ where: { userId: actor, entity: "SmsGateway" } });
    expect(JSON.stringify(log)).not.toContain("pass-word");
  });
});

