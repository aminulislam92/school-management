import { createVerify, generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accessToken, canSubmit, forgetTokens, inspectUrl, listSites, signedAssertion, sitemapStatus, submitSitemap } from "./google-api";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sa = { email: "sc@demo-1.iam.gserviceaccount.com", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const tokenOk = () => json({ access_token: "tok", expires_in: 3599 });

beforeEach(() => forgetTokens());

describe("signedAssertion", () => {
  it("is an RS256 JWT for the token endpoint, signed by the key", () => {
    const jwt = signedAssertion(sa, 1_800_000_000);
    const [h, b, s] = jwt.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const body = JSON.parse(Buffer.from(b, "base64url").toString());
    expect(body).toMatchObject({ iss: sa.email, aud: "https://oauth2.googleapis.com/token", scope: "https://www.googleapis.com/auth/webmasters", iat: 1_800_000_000, exp: 1_800_003_600 });
    const v = createVerify("RSA-SHA256");
    v.update(`${h}.${b}`);
    expect(v.verify(publicKey, Buffer.from(s, "base64url"))).toBe(true);
  });
});

describe("accessToken", () => {
  it("asks once and keeps the token", async () => {
    const f = vi.fn(async () => tokenOk());
    expect(await accessToken(sa, f as never, 0)).toEqual({ ok: true, value: "tok" });
    expect(await accessToken(sa, f as never, 1000)).toEqual({ ok: true, value: "tok" });
    expect(f).toHaveBeenCalledTimes(1);
    const body = String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body);
    expect(body).toContain("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer");
  });
  it("a refused key is badKey, no answer is network", async () => {
    expect(await accessToken(sa, (async () => json({ error: "invalid_grant" }, 400)) as never)).toMatchObject({ ok: false, error: "badKey" });
    expect(await accessToken(sa, (async () => { throw new Error("ENOTFOUND"); }) as never)).toEqual({ ok: false, error: "network" });
  });
});

describe("Search Console calls", () => {
  const withToken = (answer: (url: string, init: RequestInit) => Response) => vi.fn(async (url: string, init: RequestInit) => (url.includes("oauth2") ? tokenOk() : answer(url, init)));

  it("lists properties", async () => {
    const f = withToken(() => json({ siteEntry: [{ siteUrl: "sc-domain:diverceit.com", permissionLevel: "siteOwner" }] }));
    expect(await listSites(sa, f as never)).toEqual({ ok: true, value: [{ siteUrl: "sc-domain:diverceit.com", permissionLevel: "siteOwner" }] });
    expect(canSubmit("siteOwner") && canSubmit("siteFullUser") && !canSubmit("siteRestrictedUser")).toBe(true);
  });
  it("submits a sitemap with PUT to the escaped property and feed", async () => {
    const f = withToken(() => new Response(null, { status: 204 }));
    expect(await submitSitemap(sa, "sc-domain:diverceit.com", "https://snj.edu.diverceit.com/sitemap.xml", f as never)).toEqual({ ok: true, value: true });
    const [url, init] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Adiverceit.com/sitemaps/https%3A%2F%2Fsnj.edu.diverceit.com%2Fsitemap.xml");
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });
  it("reads a sitemap's status", async () => {
    const f = withToken(() => json({ lastSubmitted: "2026-12-20T10:00:00Z", lastDownloaded: "2026-12-21T02:00:00Z", isPending: false, errors: "0", warnings: "2" }));
    expect(await sitemapStatus(sa, "p", "s", f as never)).toEqual({ ok: true, value: { lastSubmitted: new Date("2026-12-20T10:00:00Z"), lastDownloaded: new Date("2026-12-21T02:00:00Z"), pending: false, errors: 0, warnings: 2 } });
  });
  it("inspects a page", async () => {
    const f = withToken(() => json({ inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed", lastCrawlTime: "2026-12-22T00:00:00Z" } } }));
    expect(await inspectUrl(sa, "p", "https://x/", f as never)).toEqual({ ok: true, value: { verdict: "PASS", coverage: "Submitted and indexed", lastCrawl: new Date("2026-12-22T00:00:00Z") } });
  });
  it("names Google's refusals", async () => {
    expect(await submitSitemap(sa, "p", "s", withToken(() => json({}, 403)) as never)).toMatchObject({ ok: false, error: "notOwner" });
    expect(await submitSitemap(sa, "p", "s", withToken(() => json({}, 404)) as never)).toMatchObject({ ok: false, error: "noProperty" });
    expect(await submitSitemap(sa, "p", "s", withToken(() => json({ error: { message: "Quota exceeded" } }, 429)) as never)).toMatchObject({ ok: false, error: "quota" });
    expect(await submitSitemap(sa, "p", "s", withToken(() => json({}, 500)) as never)).toMatchObject({ ok: false, error: "google" });
  });
});
