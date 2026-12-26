// The search on a school's website (rules: site-search-rules.ts). Looks only at what the site
// already shows everyone — published website notices, teachers and staff on the website (when the
// school shows them), the committee (name and post: never a phone or an address), facilities, the
// gallery, published admission circulars while online admission is on — and the site's own pages.
// Never a student. Every word must match somewhere (a word in Bangla or English digits alike);
// MySQL's LIKE through Prisma `contains` (the column's collation ignores English case).
import "server-only";
import { admissionOnline } from "@/server/admission/applications";
import { forSchool } from "@/server/db/school-db";
import { matchPages, snippet, termVariants, type SearchPageKey } from "./site-search-rules";
import { siteNav } from "./website";

export type SearchKind = "page" | "notice" | "person" | "member" | "facility" | "photo" | "video" | "admission";
export type SearchHit = { kind: SearchKind; id: string; title: string; sub?: string; text?: string; href: string; date?: Date; pageKey?: SearchPageKey };

/** Every word in one of the fields: { AND: [ { OR: [field contains word | its twin …] } … ] }. */
function every(terms: string[], fields: string[]): object {
  return { AND: terms.map((t) => ({ OR: fields.flatMap((f) => termVariants(t).map((v) => nest(f, v))) })) };
}
/** "mainSubject.nameBn" → { mainSubject: { nameBn: { contains } } } */
function nest(field: string, v: string): Record<string, unknown> {
  const [head, ...rest] = field.split(".");
  return { [head]: rest.length ? nest(rest.join("."), v) : { contains: v } };
}

/** What matches, kind by kind in a fixed order, at most `per` of each kind (the newest first where there is a date). */
export async function siteSearch(schoolId: number, terms: string[], now: Date, per = 20): Promise<SearchHit[]> {
  const sdb = forSchool(schoolId);
  const [nav, site, online] = await Promise.all([
    siteNav(schoolId, now),
    sdb.schoolWebsite.findFirst({ select: { showTeachers: true } }),
    admissionOnline(schoolId, now),
  ]);
  const showStaff = site?.showTeachers ?? true;
  const [notices, staff, members, facilities, photos, videos, circulars] = await Promise.all([
    sdb.notice.findMany({
      where: { onWebsite: true, publishedAt: { not: null, lte: now }, ...every(terms, ["title", "body"]) },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: per, select: { id: true, title: true, body: true, publishedAt: true },
    }),
    showStaff
      ? sdb.staff.findMany({
          where: { isActive: true, onWebsite: true, ...every(terms, ["nameBn", "nameEn", "designation", "mainSubject.nameBn", "mainSubject.nameEn"]) },
          orderBy: [{ siteOrder: "asc" }, { id: "asc" }], take: per,
          select: { id: true, nameBn: true, nameEn: true, designation: true, category: true, mainSubject: { select: { nameBn: true } } },
        })
      : [],
    sdb.committeeMember.findMany({ where: every(terms, ["name", "post"]), orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: per, select: { id: true, name: true, post: true } }),
    sdb.facility.findMany({ where: every(terms, ["name", "description"]), orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: per, select: { id: true, name: true, description: true } }),
    sdb.galleryPhoto.findMany({ where: every(terms, ["caption", "album"]), orderBy: [{ takenOn: "desc" }, { id: "desc" }], take: per, select: { id: true, caption: true, album: true, takenOn: true } }),
    sdb.galleryVideo.findMany({ where: every(terms, ["title"]), orderBy: [{ takenOn: "desc" }, { id: "desc" }], take: per, select: { id: true, title: true, takenOn: true } }),
    online
      ? sdb.admissionCircular.findMany({
          where: { publishedAt: { not: null, lte: now }, applyTo: { gte: now }, ...every(terms, ["title", "notes"]) },
          orderBy: { applyFrom: "desc" }, take: per, select: { id: true, title: true, notes: true, applyTo: true },
        })
      : [],
  ]);
  const has = (k: SearchPageKey) => (k === "admission" ? nav.admission : k === "teachers" ? nav.teachers : k === "committee" ? nav.committee : k === "facilities" ? nav.facilities : k === "gallery" ? nav.gallery : k === "holidays" ? nav.holidays : true);
  return [
    ...matchPages(terms, has).map((k): SearchHit => ({ kind: "page", id: `page-${k}`, title: k, href: pageHref(k), pageKey: k })),
    ...circulars.map((c): SearchHit => ({ kind: "admission", id: `admission-${c.id}`, title: c.title, text: c.notes ? snippet(c.notes, terms) : undefined, href: `/admission/${c.id}`, date: c.applyTo })),
    ...notices.map((n): SearchHit => ({ kind: "notice", id: `notice-${n.id}`, title: n.title, text: snippet(n.body, terms), href: `/notices/${n.id}`, date: n.publishedAt! })),
    ...staff.map((s): SearchHit => ({ kind: "person", id: `person-${s.id}`, title: s.nameBn || s.nameEn, sub: [s.designation, s.category === "TEACHER" ? s.mainSubject?.nameBn : null].filter(Boolean).join(" · "), href: `/teachers/${s.id}` })),
    ...members.map((m): SearchHit => ({ kind: "member", id: `member-${m.id}`, title: m.name, sub: m.post, href: `/committee#member-${m.id}` })),
    ...facilities.map((f): SearchHit => ({ kind: "facility", id: `facility-${f.id}`, title: f.name, text: f.description ? snippet(f.description, terms) : undefined, href: `/facilities?facility=${f.id}` })),
    ...photos.map((p): SearchHit => ({ kind: "photo", id: `photo-${p.id}`, title: p.caption || p.album || "", sub: p.caption && p.album ? p.album : undefined, href: "/gallery#site-photos", date: p.takenOn })),
    ...videos.map((v): SearchHit => ({ kind: "video", id: `video-${v.id}`, title: v.title, href: "/gallery#site-videos", date: v.takenOn })),
  ];
}

const pageHref = (k: SearchPageKey) => ({ notices: "/notices", admission: "/admission", teachers: "/teachers", committee: "/committee", facilities: "/facilities", gallery: "/gallery", holidays: "/holidays", results: "/portal/results", routine: "/portal/routine", login: "/login", contact: "/#site-contact" })[k];
