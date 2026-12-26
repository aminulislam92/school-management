// Each school's website and Google Search Console (T19.5): submit its sitemap, then ask what Google
// knows — when it last read the sitemap, and whether the home page is in the index. Plain `db`: a
// platform job across schools (the super admin's page, the nightly job, a school's own button
// through askAgain). Nothing here throws to the caller on Google's account: a failure is saved on
// the school's row (lastError) and returned. Closed and demo schools are never submitted.
import "server-only";
import { db } from "@/lib/db";
import { schoolOrigin } from "./site-origin";
import { canSubmit, type GoogleFailure, inspectUrl, listSites, type SiteEntry, sitemapStatus, submitSitemap } from "./google-api";
import { propertyCovers } from "./google-key";
import { activeGoogle, type GoogleConnection } from "./google-settings";
import { canAskAgain } from "./search-state";
import { pingIndexNow } from "./indexnow";

type Fetch = typeof fetch;
export type SchoolSite = { id: number; code: string; customDomain: string | null; status: string; isDemo: boolean };
export type SubmitError = GoogleFailure | "notVerified" | "notSet" | "closed" | "notFound" | "tooSoon";
export type SubmitResult = { ok: true } | { ok: false; error: SubmitError };

const siteSelect = { id: true, code: true, customDomain: true, status: true, isDemo: true } as const;

export { schoolOrigin };

/**
 * Which property the school's sitemap goes to. A subdomain: the platform's property (when it
 * covers the address). Its own domain: that domain's Domain property, else its https:// prefix
 * property — whichever the service account was added to as Owner or Full user — else none
 * (notVerified: the school's domain has to be verified and the account added first, docs/seo.md).
 */
export function chooseProperty(s: Pick<SchoolSite, "code" | "customDomain">, conn: GoogleConnection, sites: SiteEntry[] | null): string | null {
  const sitemap = `${schoolOrigin(s)}/sitemap.xml`;
  if (!s.customDomain) return propertyCovers(conn.property, sitemap) ? conn.property : null;
  const usable = new Set((sites ?? []).filter((e) => canSubmit(e.permissionLevel)).map((e) => e.siteUrl.toLowerCase()));
  for (const p of [`sc-domain:${s.customDomain}`, `https://${s.customDomain}/`, conn.property]) {
    if ((usable.has(p.toLowerCase()) || (p === conn.property && !sites)) && propertyCovers(p, sitemap)) return p;
  }
  return null;
}

async function saveError(schoolId: number, error: string, now: Date) {
  await db.searchConsoleStatus.upsert({ where: { schoolId }, update: { lastError: error, lastErrorAt: now }, create: { schoolId, lastError: error, lastErrorAt: now } });
}

type Ctx = { conn?: GoogleConnection | null; sites?: SiteEntry[] | null; f?: Fetch; now?: Date };

async function context(ctx: Ctx) {
  const conn = ctx.conn === undefined ? await activeGoogle() : ctx.conn;
  return { conn, f: ctx.f ?? fetch, now: ctx.now ?? new Date() };
}

/** Submit the school's sitemap, then read its status. */
export async function submitSchool(schoolId: number, ctx: Ctx = {}): Promise<SubmitResult> {
  const { conn, f, now } = await context(ctx);
  if (!conn) return { ok: false, error: "notSet" };
  const school = await db.school.findUnique({ where: { id: schoolId }, select: siteSelect });
  if (!school) return { ok: false, error: "notFound" };
  if (school.status !== "ACTIVE" || school.isDemo) return { ok: false, error: "closed" };
  let sites = ctx.sites ?? null;
  if (school.customDomain && !sites) {
    const list = await listSites(conn.sa, f);
    if (!list.ok) {
      await saveError(schoolId, list.error, now);
      return { ok: false, error: list.error };
    }
    sites = list.value;
  }
  const property = chooseProperty(school, conn, school.customDomain ? sites : null);
  if (!property) {
    await saveError(schoolId, "notVerified", now);
    return { ok: false, error: "notVerified" };
  }
  const sitemapUrl = `${schoolOrigin(school)}/sitemap.xml`;
  const sent = await submitSitemap(conn.sa, property, sitemapUrl, f);
  if (!sent.ok) {
    await saveError(schoolId, sent.error, now);
    return { ok: false, error: sent.error };
  }
  void pingIndexNow(schoolId, ["/"], f).catch(() => null); // Bing and others too (T19.8)
  const fresh = { property, sitemapUrl, submittedAt: now, lastError: null, lastErrorAt: null };
  await db.searchConsoleStatus.upsert({ where: { schoolId }, update: fresh, create: { schoolId, ...fresh } });
  return refreshSchool(schoolId, { conn, f, now });
}

/** Ask Google about a submitted school: the sitemap's status, and the home page in the index. */
export async function refreshSchool(schoolId: number, ctx: Ctx = {}): Promise<SubmitResult> {
  const { conn, f, now } = await context(ctx);
  if (!conn) return { ok: false, error: "notSet" };
  const [school, row] = await Promise.all([
    db.school.findUnique({ where: { id: schoolId }, select: siteSelect }),
    db.searchConsoleStatus.findUnique({ where: { schoolId }, select: { property: true, sitemapUrl: true, submittedAt: true } }),
  ]);
  if (!school) return { ok: false, error: "notFound" };
  if (school.status !== "ACTIVE" || school.isDemo) return { ok: false, error: "closed" };
  // never submitted, or the address changed (a new own domain): submit first
  if (!row?.property || !row.sitemapUrl || !row.submittedAt || row.sitemapUrl !== `${schoolOrigin(school)}/sitemap.xml`) return submitSchool(schoolId, { conn, f, now });
  const [map, home] = await Promise.all([sitemapStatus(conn.sa, row.property, row.sitemapUrl, f), inspectUrl(conn.sa, row.property, `${schoolOrigin(school)}/`, f)]);
  const failed = !map.ok ? map.error : !home.ok ? home.error : null;
  await db.searchConsoleStatus.update({
    where: { schoolId },
    data: {
      ...(map.ok ? { lastDownloadedAt: map.value.lastDownloaded, sitemapErrors: map.value.errors, sitemapWarnings: map.value.warnings, pending: map.value.pending } : {}),
      ...(home.ok ? { homeVerdict: home.value.verdict, homeCoverage: home.value.coverage, homeLastCrawl: home.value.lastCrawl } : {}),
      checkedAt: now,
      lastError: failed,
      lastErrorAt: failed ? now : null,
    },
  });
  return failed ? { ok: false, error: failed } : { ok: true };
}

/** A school's own "submit again" button: once a day. */
export async function askAgain(schoolId: number, ctx: Ctx = {}): Promise<SubmitResult> {
  const now = ctx.now ?? new Date();
  const row = await db.searchConsoleStatus.findUnique({ where: { schoolId }, select: { schoolAskedAt: true } });
  if (!canAskAgain(row?.schoolAskedAt ?? null, now)) return { ok: false, error: "tooSoon" };
  await db.searchConsoleStatus.upsert({ where: { schoolId }, update: { schoolAskedAt: now }, create: { schoolId, schoolAskedAt: now } });
  return submitSchool(schoolId, { ...ctx, now });
}

/** After a school opens or comes back (inside next/server's after()): submit, and never fail the caller. */
export function submitSoon(schoolId: number): Promise<unknown> {
  return submitSchool(schoolId).catch((e) => console.warn("[search-console] submit failed", schoolId, e));
}

export const JOB_LIMIT = 40; // schools per night: each is up to 3 calls, well inside the daily quota
const STALE_MS = 3 * 24 * 3600_000;
const RETRY_MS = 24 * 3600_000;

/**
 * The nightly job (/api/cron/search-console): open schools never submitted (or whose last try
 * failed a day ago) are submitted, the others re-read when their status is 3 days old — oldest
 * first, up to JOB_LIMIT. Stops at Google's quota. Nothing happens without a connection.
 */
export async function runSearchConsoleJob(ctx: Ctx & { only?: number[] } = {}, limit = JOB_LIMIT) {
  const { conn, f, now } = await context(ctx);
  if (!conn) return { skipped: "notSet" as const, submitted: 0, refreshed: 0, failed: 0 };
  const schools = await db.school.findMany({
    where: { status: "ACTIVE", isDemo: false, ...(ctx.only ? { id: { in: ctx.only } } : {}) },
    select: { id: true, customDomain: true, searchConsole: { select: { submittedAt: true, checkedAt: true, lastError: true, lastErrorAt: true } } },
    orderBy: { id: "asc" },
  });
  const old = (d: Date | null | undefined, ms: number) => !d || now.getTime() - d.getTime() >= ms;
  const due = schools
    .map((s) => {
      const r = s.searchConsole;
      const retryOk = !r?.lastError || old(r.lastErrorAt, RETRY_MS);
      if (!r?.submittedAt) return retryOk ? { s, kind: "submit" as const, at: 0 } : null;
      if (old(r.checkedAt, STALE_MS) && retryOk) return { s, kind: "refresh" as const, at: r.checkedAt?.getTime() ?? 0 };
      return null;
    })
    .filter((x) => x !== null)
    .sort((a, b) => a.at - b.at)
    .slice(0, limit);
  let sites: SiteEntry[] | null = null;
  if (due.some((d) => d.s.customDomain)) {
    const list = await listSites(conn.sa, f);
    if (list.ok) sites = list.value;
  }
  const out = { skipped: null, submitted: 0, refreshed: 0, failed: 0 };
  for (const d of due) {
    const r = d.kind === "submit" ? await submitSchool(d.s.id, { conn, sites, f, now }) : await refreshSchool(d.s.id, { conn, f, now });
    if (r.ok) out[d.kind === "submit" ? "submitted" : "refreshed"]++;
    else out.failed++;
    if (!r.ok && (r.error === "quota" || r.error === "badKey")) break; // the rest tomorrow
  }
  return out;
}

/** The super admin's list: every open, non-demo school with its row. */
export async function searchConsoleList() {
  return db.school.findMany({
    where: { status: "ACTIVE", isDemo: false },
    orderBy: { nameBn: "asc" },
    select: {
      id: true, code: true, nameBn: true, nameEn: true, customDomain: true,
      searchConsole: { select: { submittedAt: true, lastDownloadedAt: true, sitemapErrors: true, sitemapWarnings: true, pending: true, homeVerdict: true, homeCoverage: true, homeLastCrawl: true, checkedAt: true, lastError: true, property: true } },
    },
  });
}

/** For a school's dashboard card. */
export function schoolSearchStatus(schoolId: number) {
  return db.searchConsoleStatus.findUnique({ where: { schoolId }, select: { submittedAt: true, homeVerdict: true, homeLastCrawl: true, lastDownloadedAt: true, lastError: true, schoolAskedAt: true } });
}
