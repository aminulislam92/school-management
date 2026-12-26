// npm run test:db — Google Search Console (T19.4, T19.5): the key sealed and never logged, the
// connection test, each school's submit and status, the property of a school on its own domain,
// the nightly job's order and limits, a school's once-a-day button. Google is a fake fetch.
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { forgetTokens } from "./google-api";
import { activeGoogle, clearGoogle, googleView, saveGoogle, testGoogle } from "./google-settings";
import { askAgain, chooseProperty, refreshSchool, runSearchConsoleJob, submitSchool } from "./search-console";

const run = Date.now().toString(36);
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const EMAIL = `sc-${run}@demo-1.iam.gserviceaccount.com`;
const KEY_FILE = JSON.stringify({ type: "service_account", project_id: "demo-1", client_email: EMAIL, private_key: PEM });
const PROPERTY = "sc-domain:example.org";

const fields = { googleSaEmail: true, googleSaKeyEnc: true, googleProperty: true, googleTestedAt: true, googleTestOk: true, googleTestError: true } as const;
let kept: Record<string, unknown> | null = null;
let actor: number;
let A: number, B: number, C: number, D: number; // subdomain, own domain (verified), own domain (not), demo

type Call = { url: string; method: string };
let calls: Call[] = [];
let answers: { sites?: object; submit?: number; inspect?: object } = {};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const fake = (async (url: string, init: RequestInit) => {
  calls.push({ url, method: init.method ?? "GET" });
  if (url.includes("oauth2")) return json({ access_token: "tok", expires_in: 3600 });
  if (url.endsWith("/sites")) return json(answers.sites ?? { siteEntry: [] });
  if (url.includes("/sitemaps/") && init.method === "PUT") return new Response(null, { status: answers.submit ?? 204 });
  if (url.includes("/sitemaps/")) return json({ lastSubmitted: "2026-12-20T10:00:00Z", lastDownloaded: "2026-12-21T02:00:00Z", isPending: false, errors: "0", warnings: "1" });
  if (url.includes("urlInspection")) return json(answers.inspect ?? { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" } } });
  return json({}, 404);
}) as unknown as typeof fetch;

const root = (process.env.ROOT_DOMAIN ?? "localhost").replace(/:\d+$/, "");

beforeAll(async () => {
  process.env.SECRET_BOX_KEY ||= Buffer.alloc(32, 7).toString("base64");
  kept = await db.platformSetting.findUnique({ where: { id: 1 }, select: fields });
  actor = (await db.user.create({ data: { email: `gsc-${run}@x.test` } })).id;
  const mk = (code: string, extra: object = {}) => db.school.create({ data: { code, nameBn: code, nameEn: code, levels: [], ...extra } }).then((s) => s.id);
  A = await mk(`gsc-a-${run}`);
  B = await mk(`gsc-b-${run}`, { customDomain: `b-${run}.edu.bd` });
  C = await mk(`gsc-c-${run}`, { customDomain: `c-${run}.edu.bd` });
  D = await mk(`gsc-d-${run}`, { isDemo: true });
});
beforeEach(() => {
  calls = [];
  answers = {};
  forgetTokens();
});
afterAll(async () => {
  if (kept) await db.platformSetting.update({ where: { id: 1 }, data: kept });
  await new Promise((r) => setTimeout(r, 200)); // the IndexNow pings that were not awaited
  await db.searchConsoleStatus.deleteMany({ where: { schoolId: { in: [A, B, C, D] } } });
  await db.schoolWebsite.deleteMany({ where: { schoolId: { in: [A, B, C, D] } } });
  await db.school.deleteMany({ where: { id: { in: [A, B, C, D] } } });
  await db.auditLog.deleteMany({ where: { userId: actor } });
  await db.user.delete({ where: { id: actor } });
  await db.$disconnect();
});

describe("the connection", () => {
  it("keeps the key sealed, shows and logs only the account's email", async () => {
    expect(await saveGoogle({ keyFile: "{}", property: "" }, actor)).toEqual({ ok: false, error: "notServiceAccount" });
    expect(await saveGoogle({ keyFile: KEY_FILE, property: "example.org" }, actor)).toEqual({ ok: false, error: "property" });
    expect(await saveGoogle({ keyFile: KEY_FILE, property: PROPERTY }, actor)).toEqual({ ok: true });
    const row = await db.platformSetting.findUniqueOrThrow({ where: { id: 1 }, select: fields });
    expect(row.googleSaKeyEnc).toMatch(/^v1:/);
    expect(row.googleSaKeyEnc).not.toContain("PRIVATE KEY");
    const view = await googleView();
    expect(view).toMatchObject({ email: EMAIL, connected: true, property: PROPERTY });
    expect(JSON.stringify(view)).not.toContain("PRIVATE");
    const logs = await db.auditLog.findMany({ where: { userId: actor, entity: "PlatformSetting" } });
    expect(JSON.stringify(logs)).not.toContain("PRIVATE");
    expect(logs.at(-1)?.after).toMatchObject({ googleAccount: EMAIL, googleKey: "new" });
    expect((await activeGoogle())?.sa.privateKey).toContain("BEGIN PRIVATE KEY");
  });

  it("a blank key keeps the saved one", async () => {
    expect(await saveGoogle({ keyFile: "", property: PROPERTY }, actor)).toEqual({ ok: true });
    expect((await activeGoogle())?.sa.email).toBe(EMAIL);
  });

  it("the test says whether the account may submit for the property", async () => {
    answers.sites = { siteEntry: [] };
    expect(await testGoogle(actor, fake)).toEqual({ ok: false, error: "noAccess" });
    answers.sites = { siteEntry: [{ siteUrl: PROPERTY, permissionLevel: "siteRestrictedUser" }] };
    expect(await testGoogle(actor, fake)).toEqual({ ok: false, error: "notOwner" });
    answers.sites = { siteEntry: [{ siteUrl: PROPERTY, permissionLevel: "siteOwner" }] };
    expect(await testGoogle(actor, fake)).toEqual({ ok: true, level: "siteOwner" });
    expect(await googleView()).toMatchObject({ testOk: true, testError: null });
  });
});

describe("a school's sitemap", () => {
  it("a subdomain goes to the platform's property (when it covers it)", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    expect(chooseProperty({ code: "x", customDomain: null }, conn, null)).toBe(`sc-domain:${root}`);
    expect(chooseProperty({ code: "x", customDomain: null }, { ...conn, property: "sc-domain:other.org" }, null)).toBeNull();
    const sites = [{ siteUrl: "https://b.edu.bd/", permissionLevel: "siteFullUser" }, { siteUrl: "sc-domain:c.edu.bd", permissionLevel: "siteUnverifiedUser" }];
    expect(chooseProperty({ code: "b", customDomain: "b.edu.bd" }, conn, sites)).toBe("https://b.edu.bd/");
    expect(chooseProperty({ code: "c", customDomain: "c.edu.bd" }, conn, sites)).toBeNull();
  });

  it("submits, then reads the sitemap's status and the home page", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    const now = new Date("2026-12-27T00:00:00Z");
    expect(await submitSchool(A, { conn, f: fake, now })).toEqual({ ok: true });
    expect(calls.map((c) => c.method + " " + c.url.split("?")[0].replace(/^https:\/\/[^/]+/, ""))).toEqual([
      "POST /token",
      `PUT /webmasters/v3/sites/${encodeURIComponent(`sc-domain:${root}`)}/sitemaps/${encodeURIComponent(`https://gsc-a-${run}.${root}/sitemap.xml`)}`,
      `GET /webmasters/v3/sites/${encodeURIComponent(`sc-domain:${root}`)}/sitemaps/${encodeURIComponent(`https://gsc-a-${run}.${root}/sitemap.xml`)}`,
      "POST /v1/urlInspection/index:inspect",
    ]);
    expect(await db.searchConsoleStatus.findUnique({ where: { schoolId: A } })).toMatchObject({
      property: `sc-domain:${root}`, submittedAt: now, lastDownloadedAt: new Date("2026-12-21T02:00:00Z"), sitemapErrors: 0, sitemapWarnings: 1, homeVerdict: "NEUTRAL", checkedAt: now, lastError: null,
    });
    answers.inspect = { inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: "2026-12-26T00:00:00Z" } } };
    expect(await refreshSchool(A, { conn, f: fake, now })).toEqual({ ok: true });
    expect((await db.searchConsoleStatus.findUnique({ where: { schoolId: A } }))?.homeVerdict).toBe("PASS");
  });

  it("an own domain needs its property; without it: notVerified, kept on the row", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    answers.sites = { siteEntry: [{ siteUrl: `sc-domain:b-${run}.edu.bd`, permissionLevel: "siteOwner" }] };
    expect(await submitSchool(B, { conn, f: fake })).toEqual({ ok: true });
    expect(await submitSchool(C, { conn, f: fake })).toEqual({ ok: false, error: "notVerified" });
    expect(await db.searchConsoleStatus.findUnique({ where: { schoolId: C } })).toMatchObject({ lastError: "notVerified", submittedAt: null });
  });

  it("Google's refusal is kept; demo and closed schools are never sent", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    answers.submit = 403;
    expect(await submitSchool(A, { conn, f: fake })).toEqual({ ok: false, error: "notOwner" });
    expect((await db.searchConsoleStatus.findUnique({ where: { schoolId: A } }))?.lastError).toBe("notOwner");
    calls = [];
    expect(await submitSchool(D, { conn, f: fake })).toEqual({ ok: false, error: "closed" });
    expect(calls).toEqual([]);
    expect(await submitSchool(A, { conn: null, f: fake })).toEqual({ ok: false, error: "notSet" });
  });

  it("a school asks again once a day", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    const now = new Date("2026-12-27T10:00:00Z");
    expect(await askAgain(A, { conn, f: fake, now })).toEqual({ ok: true });
    expect(await askAgain(A, { conn, f: fake, now: new Date(now.getTime() + 3600_000) })).toEqual({ ok: false, error: "tooSoon" });
  });
});

describe("the nightly job", () => {
  it("submits the never-submitted, re-reads the 3-day-old, skips the fresh and the demo", async () => {
    const conn = { sa: { email: EMAIL, privateKey: PEM }, property: `sc-domain:${root}` };
    await db.searchConsoleStatus.deleteMany({ where: { schoolId: { in: [A, B, C, D] } } });
    const now = new Date("2027-01-10T00:00:00Z");
    answers.sites = { siteEntry: [{ siteUrl: `sc-domain:b-${run}.edu.bd`, permissionLevel: "siteOwner" }] };
    expect(await runSearchConsoleJob({ conn, f: fake, now, only: [A, B, C, D] })).toEqual({ skipped: null, submitted: 2, refreshed: 0, failed: 1 });
    // C failed (notVerified): not tried again the same day; A and B fresh
    expect(await runSearchConsoleJob({ conn, f: fake, now: new Date(now.getTime() + 3600_000), only: [A, B, C, D] })).toEqual({ skipped: null, submitted: 0, refreshed: 0, failed: 0 });
    const later = new Date(now.getTime() + 3 * 24 * 3600_000);
    expect(await runSearchConsoleJob({ conn, f: fake, now: later, only: [A, B, C, D] }, 2)).toMatchObject({ submitted: 0 });
    expect(await runSearchConsoleJob({ conn: null, f: fake, now })).toMatchObject({ skipped: "notSet" });
  });

  it("forgetting the account stops everything", async () => {
    await clearGoogle(actor);
    expect(await activeGoogle()).toBeNull();
    expect(await googleView()).toMatchObject({ connected: false, email: null });
  });
});
