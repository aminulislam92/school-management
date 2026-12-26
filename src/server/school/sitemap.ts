// The sitemap of a school's website (T19.2): its public pages that have something on them (the
// same checks as the menu: siteNav), every public notice and the admission circulars a parent
// may open — on the school's own address (its domain when it has one). A closed school: none.
import "server-only";
import type { MetadataRoute } from "next";
import { forSchool } from "@/server/db/school-db";
import { publicCirculars } from "@/server/admission/circulars";
import { siteNav } from "./website";

const MAX_NOTICES = 2000;

export async function schoolSitemap(school: { id: number; status: string }, origin: string, now: Date): Promise<MetadataRoute.Sitemap> {
  if (school.status !== "ACTIVE") return [];
  const sdb = forSchool(school.id);
  const [nav, notices, circulars, site] = await Promise.all([
    siteNav(school.id, now),
    sdb.notice.findMany({ where: { onWebsite: true, publishedAt: { not: null, lte: now } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: MAX_NOTICES, select: { id: true, publishedAt: true } }),
    publicCirculars(sdb, now),
    sdb.schoolWebsite.findFirst({ select: { updatedAt: true } }),
  ]);
  const url = (path: string) => `${origin}${path}`;
  const latest = notices[0]?.publishedAt ?? site?.updatedAt ?? undefined;
  const out: MetadataRoute.Sitemap = [
    { url: url("/"), lastModified: latest, changeFrequency: "daily", priority: 1 },
    { url: url("/notices"), lastModified: latest, changeFrequency: "daily", priority: 0.8 },
  ];
  if (nav.admission || circulars.length) out.push({ url: url("/admission"), changeFrequency: "weekly", priority: 0.8 });
  for (const [on, path] of [[nav.teachers, "/teachers"], [nav.gallery, "/gallery"], [nav.committee, "/committee"], [nav.facilities, "/facilities"], [nav.holidays, "/holidays"]] as const) {
    if (on) out.push({ url: url(path), lastModified: site?.updatedAt, changeFrequency: "monthly", priority: 0.6 });
  }
  for (const c of circulars) out.push({ url: url(`/admission/${c.id}`), lastModified: c.publishedAt ?? undefined, changeFrequency: "weekly", priority: 0.7 });
  for (const n of notices) out.push({ url: url(`/notices/${n.id}`), lastModified: n.publishedAt ?? undefined, changeFrequency: "monthly", priority: 0.5 });
  return out;
}
