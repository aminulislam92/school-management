// Talking to Google Search Console for the platform (T19.4), with no Google package: a service
// account signs a short JWT (RS256, node:crypto) and trades it for an access token, kept for 55
// minutes. Then: the list of properties it can use, submitting a sitemap, a sitemap's status,
// and URL Inspection of one page. Every answer is { ok, … } or { ok: false, error } — never thrown —
// with the reason as one of GoogleFailure, which the pages say in Bangla. `fetch` can be passed in (tests).
import { createSign } from "node:crypto";
import type { ServiceAccount } from "./google-key";

export type GoogleFailure = "badKey" | "notOwner" | "noProperty" | "quota" | "network" | "google";
type Fetch = typeof fetch;
type Result<T> = { ok: true; value: T } | { ok: false; error: GoogleFailure; detail?: string };

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const WEBMASTERS = "https://www.googleapis.com/webmasters/v3";
const INSPECT_URL = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";
const SCOPE = "https://www.googleapis.com/auth/webmasters"; // submitting needs the full scope, not .readonly
const TIMEOUT_MS = 20_000;

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** The signed request for a token (exported for the test, which checks the signature). */
export function signedAssertion(sa: ServiceAccount, nowSec: number): string {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: sa.email, scope: SCOPE, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }));
  const sign = createSign("RSA-SHA256");
  sign.update(`${head}.${body}`);
  return `${head}.${body}.${b64url(sign.sign(sa.privateKey))}`;
}

const tokens = new Map<string, { token: string; until: number }>();
export const forgetTokens = () => tokens.clear();

async function call(f: Fetch, url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return null;
  }
}

async function failure(res: Response | null, onAuth: GoogleFailure = "notOwner"): Promise<{ ok: false; error: GoogleFailure; detail?: string }> {
  if (!res) return { ok: false, error: "network" };
  const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
  if (res.status === 429 || /quota|rateLimit/i.test(detail)) return { ok: false, error: "quota", detail };
  if (res.status === 401) return { ok: false, error: "badKey", detail };
  if (res.status === 403) return { ok: false, error: onAuth, detail };
  if (res.status === 404) return { ok: false, error: "noProperty", detail };
  return { ok: false, error: "google", detail };
}

export async function accessToken(sa: ServiceAccount, f: Fetch = fetch, now = Date.now()): Promise<Result<string>> {
  const cached = tokens.get(sa.email);
  if (cached && cached.until > now) return { ok: true, value: cached.token };
  let assertion: string;
  try {
    assertion = signedAssertion(sa, Math.floor(now / 1000));
  } catch {
    return { ok: false, error: "badKey" };
  }
  const res = await call(f, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!res) return { ok: false, error: "network" };
  if (!res.ok) {
    // a deleted or disabled key: invalid_grant / unauthorized_client
    const f2 = await failure(res);
    return res.status === 400 || res.status === 401 ? { ok: false, error: "badKey", detail: f2.detail } : f2;
  }
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!json?.access_token) return { ok: false, error: "google" };
  tokens.set(sa.email, { token: json.access_token, until: now + Math.min(55 * 60, (json.expires_in ?? 3600) - 60) * 1000 });
  return { ok: true, value: json.access_token };
}

async function authed<T>(sa: ServiceAccount, f: Fetch, url: string, init: RequestInit, read: (res: Response) => Promise<T>): Promise<Result<T>> {
  const t = await accessToken(sa, f);
  if (!t.ok) return t;
  const res = await call(f, url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t.value}` } });
  if (!res?.ok) return failure(res);
  return { ok: true, value: await read(res) };
}

export type SiteEntry = { siteUrl: string; permissionLevel: string };
/** The properties the service account was added to, with its level (siteOwner, siteFullUser, …). */
export function listSites(sa: ServiceAccount, f: Fetch = fetch): Promise<Result<SiteEntry[]>> {
  return authed(sa, f, `${WEBMASTERS}/sites`, { method: "GET" }, async (res) => {
    const j = (await res.json().catch(() => ({}))) as { siteEntry?: SiteEntry[] };
    return j.siteEntry ?? [];
  });
}

/** Levels that may submit sitemaps and inspect pages. */
export const canSubmit = (level: string | undefined) => level === "siteOwner" || level === "siteFullUser";

const sitemapUrl = (property: string, feed: string) => `${WEBMASTERS}/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(feed)}`;

export function submitSitemap(sa: ServiceAccount, property: string, feed: string, f: Fetch = fetch): Promise<Result<true>> {
  return authed(sa, f, sitemapUrl(property, feed), { method: "PUT" }, async () => true as const);
}

export type SitemapStatus = { lastSubmitted: Date | null; lastDownloaded: Date | null; pending: boolean; errors: number; warnings: number };
const date = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function sitemapStatus(sa: ServiceAccount, property: string, feed: string, f: Fetch = fetch): Promise<Result<SitemapStatus>> {
  return authed(sa, f, sitemapUrl(property, feed), { method: "GET" }, async (res) => {
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { lastSubmitted: date(j.lastSubmitted), lastDownloaded: date(j.lastDownloaded), pending: j.isPending === true, errors: int(j.errors), warnings: int(j.warnings) };
  });
}

export type PageStatus = { verdict: string; coverage: string | null; lastCrawl: Date | null };
/** What Google's index says about one page (2,000 a day per property). */
export function inspectUrl(sa: ServiceAccount, property: string, url: string, f: Fetch = fetch): Promise<Result<PageStatus>> {
  return authed(
    sa,
    f,
    INSPECT_URL,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inspectionUrl: url, siteUrl: property, languageCode: "en" }) },
    async (res) => {
      const j = (await res.json().catch(() => ({}))) as { inspectionResult?: { indexStatusResult?: Record<string, unknown> } };
      const r = j.inspectionResult?.indexStatusResult ?? {};
      return { verdict: typeof r.verdict === "string" ? r.verdict : "VERDICT_UNSPECIFIED", coverage: typeof r.coverageState === "string" ? r.coverageState.slice(0, 160) : null, lastCrawl: date(r.lastCrawlTime) };
    },
  );
}
