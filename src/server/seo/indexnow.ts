// IndexNow (T19.8): tells Bing, Yandex and the other engines that take part about a new or changed
// page at once (Google doesn't take part — its sitemap is submitted through Search Console). Each
// school has its own key (SchoolWebsite.indexNowKey, made on first use), which the engines check at
// https://<site>/<key>.txt (src/proxy.ts → /api/indexnow-key). Pinged when a website notice or an
// admission circular is published, and with each Search Console submit. Never fails the caller;
// closed and demo schools, and a site on localhost, are never pinged.
import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { schoolOrigin } from "./site-origin";

export const INDEXNOW_URL = "https://api.indexnow.org/indexnow";
export const KEY_RE = /^[0-9a-f]{32}$/;

/** The school's key, made (and kept) the first time. */
export async function indexNowKey(schoolId: number): Promise<string> {
  const sdb = forSchool(schoolId);
  const site = await sdb.schoolWebsite.findFirst({ select: { indexNowKey: true } });
  if (site?.indexNowKey) return site.indexNowKey;
  const key = randomBytes(16).toString("hex");
  if (site) await sdb.schoolWebsite.updateMany({ where: { indexNowKey: null }, data: { indexNowKey: key } });
  else await sdb.schoolWebsite.create({ data: { schoolId, indexNowKey: key } }).catch(() => null); // two at once: the other one won
  return (await sdb.schoolWebsite.findFirst({ select: { indexNowKey: true } }))?.indexNowKey ?? key;
}

/** Whether `key` is this school's (the key file's route). */
export async function isSchoolKey(schoolId: number, key: string): Promise<boolean> {
  if (!KEY_RE.test(key)) return false;
  const site = await forSchool(schoolId).schoolWebsite.findFirst({ select: { indexNowKey: true } });
  return site?.indexNowKey === key;
}

const local = (host: string) => host === "localhost" || host.endsWith(".localhost") || !host.includes(".");

/** Tell the engines about some of the school's pages ("/notices/12"). Returns whether they were sent. */
export async function pingIndexNow(schoolId: number, paths: string[], f: typeof fetch = fetch): Promise<boolean> {
  try {
    const school = await db.school.findUnique({ where: { id: schoolId }, select: { code: true, customDomain: true, status: true, isDemo: true } });
    if (!school || school.status !== "ACTIVE" || school.isDemo || paths.length === 0) return false;
    const origin = schoolOrigin(school);
    const host = new URL(origin).host;
    if (local(host)) return false;
    const key = await indexNowKey(schoolId);
    const res = await f(INDEXNOW_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${origin}/${key}.txt`, urlList: [...new Set(paths)].slice(0, 100).map((p) => `${origin}${p}`) }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok || res.status === 202;
  } catch (e) {
    console.warn("[indexnow] not sent", schoolId, e instanceof Error ? e.message : e);
    return false;
  }
}

/** A notice was published: only one on the website. */
export async function pingNotice(schoolId: number, noticeId: number, f: typeof fetch = fetch) {
  const n = await forSchool(schoolId).notice.findUnique({ where: { id: noticeId }, select: { onWebsite: true, publishedAt: true } });
  if (!n?.onWebsite || !n.publishedAt) return false;
  return pingIndexNow(schoolId, [`/notices/${noticeId}`, "/notices", "/"], f);
}
