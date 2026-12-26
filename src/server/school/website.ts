// The school's public home page (T6.8): what the admin writes (/admin/settings/website) and
// what visitors see (/ on the school's site). The page shows only public things: the school's
// profile, the admin's own text and pictures, notices marked "on the website", counts, and
// staff names and designations (a photo or phone number only where the school ticked it: site-people.ts).
import "server-only";
import { randomBytes } from "node:crypto";
import { cache } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { admissionOnline } from "@/server/admission/applications";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { getFooterCredit } from "@/server/super/footer-credit";
import { sitePeople } from "./site-people";
import { publicCommittee } from "./committee";
import { listPhotos, listVideos } from "./gallery";
import { listFacilities } from "./facilities";
import type { WebsiteInput } from "./website-schema";
import type { SliderEffect } from "./slider-settings";
import type { SignboardBorder } from "./signboard";

export * from "./website-schema";

export type WebsiteImage = "head" | "chair";
const FIELD = { head: "headPhotoUrl", chair: "chairPhotoUrl" } as const;

export function getWebsite(sdb: SchoolDb) {
  return sdb.schoolWebsite.findFirst({
    select: { theme: true, tagline: true, about: true, foundedYear: true, headName: true, headTitle: true, headMessage: true, headPhotoUrl: true, chairName: true, chairTitle: true, chairMessage: true, chairPhotoUrl: true, officeHours: true, mapQuery: true, facebookUrl: true, youtubeUrl: true, showTeachers: true, showStats: true, sliderEffect: true, sliderSeconds: true, facilitiesAuto: true, signboardBorder: true, googleVerification: true },
  });
}

export async function saveWebsite(sdb: SchoolDb, schoolId: number, input: WebsiteInput, actorId: number): Promise<{ changed: boolean }> {
  const before = await getWebsite(sdb);
  const after = { ...input };
  await sdb.$transaction(async (tx) => {
    if (before) await tx.schoolWebsite.updateMany({ data: after });
    else await tx.schoolWebsite.create({ data: { schoolId, ...after } });
    await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: before ? pick(before) : undefined, after: pick(after) });
  });
  return { changed: true };
}
const pick = (w: Partial<WebsiteInput>) => ({ theme: w.theme, tagline: w.tagline, about: w.about, foundedYear: w.foundedYear, headName: w.headName, headTitle: w.headTitle, headMessage: w.headMessage, chairName: w.chairName, chairTitle: w.chairTitle, chairMessage: w.chairMessage, officeHours: w.officeHours, mapQuery: w.mapQuery, facebookUrl: w.facebookUrl, youtubeUrl: w.youtubeUrl, showTeachers: w.showTeachers, showStats: w.showStats });

/** The slider's animation (slider-settings.ts); audited. */
export async function saveSliderSettings(sdb: SchoolDb, schoolId: number, input: { effect: SliderEffect; seconds: number }, actorId: number): Promise<{ changed: boolean }> {
  const before = await sdb.schoolWebsite.findFirst({ select: { sliderEffect: true, sliderSeconds: true } });
  const data = { sliderEffect: input.effect, sliderSeconds: input.seconds };
  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: before ?? undefined, after: data });
    if (!changed) return;
    if (before) await tx.schoolWebsite.updateMany({ data });
    else await tx.schoolWebsite.create({ data: { schoolId, ...data } });
  });
  return { changed };
}

/** The home page signboard's border (signboard.ts); audited, nothing written when it is the same. */
export async function saveSignboardBorder(sdb: SchoolDb, schoolId: number, border: SignboardBorder, actorId: number): Promise<{ changed: boolean }> {
  const before = await sdb.schoolWebsite.findFirst({ select: { signboardBorder: true } });
  const data = { signboardBorder: border };
  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: before ?? undefined, after: data });
    if (!changed) return;
    if (before) await tx.schoolWebsite.updateMany({ data });
    else await tx.schoolWebsite.create({ data: { schoolId, ...data } });
  });
  return { changed };
}

/** Search Console's HTML tag code (T19.7), checked by parseVerification; null removes it. */
export async function saveGoogleVerification(sdb: SchoolDb, schoolId: number, code: string | null, actorId: number): Promise<{ changed: boolean }> {
  const before = await sdb.schoolWebsite.findFirst({ select: { googleVerification: true } });
  const data = { googleVerification: code };
  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: before ?? { googleVerification: null }, after: data });
    if (!changed) return;
    if (before) await tx.schoolWebsite.updateMany({ data });
    else await tx.schoolWebsite.create({ data: { schoolId, ...data } });
  });
  return { changed };
}

/** The website's result search (/results): on or off, the date of birth asked or not, marks shown or only grades. */
export type ResultSearchSettings = { showResults: boolean; resultsNeedDob: boolean; resultsShowMarks: boolean };

export async function saveResultSearch(sdb: SchoolDb, schoolId: number, data: ResultSearchSettings, actorId: number): Promise<{ changed: boolean }> {
  const before = await sdb.schoolWebsite.findFirst({ select: { showResults: true, resultsNeedDob: true, resultsShowMarks: true } });
  let changed = false;
  await sdb.$transaction(async (tx) => {
    changed = await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "SchoolWebsite", entityId: schoolId, before: before ?? undefined, after: data });
    if (!changed) return;
    if (before) await tx.schoolWebsite.updateMany({ data });
    else await tx.schoolWebsite.create({ data: { schoolId, ...data } });
  });
  return { changed };
}

/** Cleans and stores the head's / president's photo (3:4), then removes the old file. */
export async function setWebsiteImage(sdb: SchoolDb, schoolId: number, kind: WebsiteImage, upload: Buffer, actorId: number) {
  const cleaned = await cleanImage(upload, "photo");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  // "site-" in the name makes it public (src/app/api/files/[...key]/route.ts); random so caches never show an old one
  const key = `schools/${schoolId}/site-${kind}-${randomBytes(6).toString("hex")}.${cleaned.ext}`;
  await store.put(key, cleaned.data);
  const field = FIELD[kind];
  try {
    const before = await getWebsite(sdb);
    const old = before?.[field] ?? null;
    await sdb.$transaction(async (tx) => {
      if (before) await tx.schoolWebsite.updateMany({ data: { [field]: key } });
      else await tx.schoolWebsite.create({ data: { schoolId, [field]: key } });
      await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SchoolWebsite", entityId: schoolId, before: { [field]: old }, after: { [field]: key } });
    });
    if (old) await store.delete(old).catch(() => {});
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
  return { ok: true as const, key };
}

export async function removeWebsiteImage(sdb: SchoolDb, schoolId: number, kind: WebsiteImage, actorId: number) {
  const field = FIELD[kind];
  const old = (await getWebsite(sdb))?.[field];
  if (!old) return;
  await sdb.$transaction(async (tx) => {
    await tx.schoolWebsite.updateMany({ data: { [field]: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SchoolWebsite", entityId: schoolId, before: { [field]: old }, after: { [field]: null } });
  });
  await getFileStore().delete(old).catch(() => {});
}

// ── The slider's pictures ─────────────────────────────────────────────

export const MAX_SLIDES = 9;
const slideSelect = { id: true, imageUrl: true, caption: true } as const;

export function listSlides(sdb: SchoolDb) {
  return sdb.siteSlide.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: slideSelect });
}

/** A new picture at the end of the slider: cleaned to 5:2, at most MAX_SLIDES. */
export async function addSlide(sdb: SchoolDb, schoolId: number, upload: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "tooMany" }> {
  if ((await sdb.siteSlide.count()) >= MAX_SLIDES) return { ok: false, error: "tooMany" };
  const cleaned = await cleanImage(upload, "slide");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  const key = `schools/${schoolId}/site-slide-${randomBytes(6).toString("hex")}.${cleaned.ext}`; // "site-": public
  await store.put(key, cleaned.data);
  try {
    const added = await sdb.$transaction(async (tx) => {
      if ((await tx.siteSlide.count()) >= MAX_SLIDES) return false; // two uploads at once
      const last = await tx.siteSlide.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
      const row = await tx.siteSlide.create({ data: { schoolId, imageUrl: key, sortOrder: (last?.sortOrder ?? -1) + 1 } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "SiteSlide", entityId: row.id, after: { imageUrl: key } });
      return true;
    });
    if (!added) {
      await store.delete(key).catch(() => {});
      return { ok: false, error: "tooMany" };
    }
  } catch (e) {
    await store.delete(key).catch(() => {});
    throw e;
  }
  return { ok: true, key };
}

export async function removeSlide(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const slide = await sdb.siteSlide.findFirst({ where: { id }, select: slideSelect });
  if (!slide) return;
  await sdb.$transaction(async (tx) => {
    await tx.siteSlide.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "SiteSlide", entityId: id, before: { imageUrl: slide.imageUrl, caption: slide.caption } });
  });
  await getFileStore().delete(slide.imageUrl).catch(() => {});
}

/** One place earlier (-1) or later (1); the order is written out again as 0, 1, 2 … */
export async function moveSlide(sdb: SchoolDb, schoolId: number, id: number, step: -1 | 1, actorId: number) {
  const slides = await listSlides(sdb);
  const at = slides.findIndex((x) => x.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= slides.length) return;
  [slides[at], slides[to]] = [slides[to], slides[at]];
  await sdb.$transaction(async (tx) => {
    for (const [i, x] of slides.entries()) await tx.siteSlide.updateMany({ where: { id: x.id }, data: { sortOrder: i } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SiteSlide", entityId: id, before: { position: at + 1 }, after: { position: to + 1 } });
  });
}

export async function setSlideCaption(sdb: SchoolDb, schoolId: number, id: number, raw: string, actorId: number): Promise<{ ok: boolean }> {
  const caption = raw.replace(/\s+/g, " ").trim().slice(0, 120) || null;
  const slide = await sdb.siteSlide.findFirst({ where: { id }, select: slideSelect });
  if (!slide) return { ok: false };
  await sdb.$transaction(async (tx) => {
    await tx.siteSlide.updateMany({ where: { id }, data: { caption } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SiteSlide", entityId: id, before: { caption: slide.caption }, after: { caption } });
  });
  return { ok: true };
}

// ── What visitors see ─────────────────────────────────────────────────

const publicNotice = { onWebsite: true, publishedAt: { not: null } } as const;

export async function publicHome(sdb: SchoolDb, schoolId: number, now: Date) {
  const [site, slides, committee, facilities, photos, videos, photoCount, videoCount, school, notices, students, staffCount, classes, people] = await Promise.all([
    getWebsite(sdb),
    listSlides(sdb),
    publicCommittee(sdb),
    listFacilities(sdb),
    listPhotos(sdb, 12),
    listVideos(sdb, 6),
    sdb.galleryPhoto.count(),
    sdb.galleryVideo.count(),
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, board: true, phone: true, email: true, district: true, upazila: true, addressLine: true, levels: true } }),
    sdb.notice.findMany({ where: { ...publicNotice, publishedAt: { lte: now } }, orderBy: { publishedAt: "desc" }, take: 6, select: { id: true, title: true, publishedAt: true, attachmentUrl: true } }),
    sdb.student.count({ where: { status: "ACTIVE" } }),
    sdb.staff.count({ where: { isActive: true } }),
    sdb.schoolClass.count({ where: { isActive: true } }),
    sitePeople(sdb, 12),
  ]);
  return { site, slides, committee, facilities, gallery: { photos, videos, counts: { photos: photoCount, videos: videoCount } }, school, notices, stats: { students, staff: staffCount, classes }, people, thisYear: Number(now.toLocaleString("en-US", { year: "numeric", timeZone: "Asia/Dhaka" })) };
}
export type PublicHome = Awaited<ReturnType<typeof publicHome>>;

/** One public notice (marked for the website, already out), or null. */
export function publicNoticeById(sdb: SchoolDb, id: number, now: Date) {
  return sdb.notice.findFirst({ where: { id, ...publicNotice, publishedAt: { lte: now } }, select: { id: true, title: true, body: true, publishedAt: true, attachmentUrl: true } });
}

/** Is this file the PDF of a public notice? (served to visitors without a login) */
export async function isPublicNoticeFile(schoolId: number, key: string, now = new Date()) {
  return (await db.notice.count({ where: { schoolId, attachmentUrl: key, onWebsite: true, publishedAt: { lte: now } } })) > 0;
}

/** The public notices, newest first, a page at a time (the /notices page). */
export async function publicNotices(sdb: SchoolDb, now: Date, page: number, perPage = 20) {
  const where = { ...publicNotice, publishedAt: { lte: now } };
  const [total, rows] = await Promise.all([
    sdb.notice.count({ where }),
    sdb.notice.findMany({ where, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], skip: (page - 1) * perPage, take: perPage, select: { id: true, title: true, publishedAt: true, attachmentUrl: true } }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / perPage)), rows };
}

/**
 * The menu and the headline strip under every public page's top bar: a link only where there is
 * something to open (a message, the teachers, an open admission, the result search), and the latest public notices.
 */
export async function siteNav(schoolId: number, now: Date) {
  const sdb = forSchool(schoolId);
  const year = Number(toDhakaYmd(now).slice(0, 4));
  const [site, staff, members, facilities, pictures, notices, online, circulars, holidays] = await Promise.all([
    sdb.schoolWebsite.findFirst({ select: { headMessage: true, chairMessage: true, showTeachers: true, showResults: true } }),
    sdb.staff.count({ where: { isActive: true, onWebsite: true } }),
    sdb.committeeMember.count(),
    sdb.facility.count(),
    Promise.all([sdb.galleryPhoto.count(), sdb.galleryVideo.count()]).then(([a, b]) => a + b),
    sdb.notice.findMany({ where: { ...publicNotice, publishedAt: { lte: now } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 8, select: { id: true, title: true, publishedAt: true } }),
    admissionOnline(schoolId, now),
    sdb.admissionCircular.count({ where: { publishedAt: { not: null, lte: now }, applyTo: { gte: new Date(now.getTime() - 60 * 24 * 3600_000) } } }),
    // T27.4: the holiday list, when this year has holidays on the website
    sdb.holiday.count({ where: { onWebsite: true, date: { gte: dateOnly(`${year}-01-01`), lte: dateOnly(`${year}-12-31`) } } }),
  ]);
  const week = now.getTime() - 7 * 24 * 3600_000;
  return {
    messages: !!(site?.headMessage || site?.chairMessage),
    teachers: (site?.showTeachers ?? true) && staff > 0,
    committee: members > 0,
    gallery: pictures > 0,
    facilities: facilities > 0,
    admission: online && circulars > 0,
    results: site?.showResults ?? false, // the result search (/results), turned on in the website settings
    holidays: holidays > 0,
    headlines: notices.map((n) => ({ id: n.id, title: n.title, isNew: n.publishedAt!.getTime() >= week })),
  };
}
export type SiteNavData = Awaited<ReturnType<typeof siteNav>>;
/** siteNav for this request, read once: the header and the side columns (side-links.tsx) both use it. */
export const siteNavNow = cache(async (schoolId: number) => {
  await connection(); // the notices that are out now
  return siteNav(schoolId, new Date());
});

/** The footer of every public page: the school's board, office hours, map, social pages, tagline, and the platform's credit line. */
export async function siteFooter(schoolId: number) {
  const sdb = forSchool(schoolId);
  const [site, school, credit] = await Promise.all([
    sdb.schoolWebsite.findFirst({ select: { tagline: true, officeHours: true, mapQuery: true, facebookUrl: true, youtubeUrl: true } }),
    db.school.findUnique({ where: { id: schoolId }, select: { board: true } }),
    getFooterCredit(),
  ]);
  return { ...(site ?? { tagline: null, officeHours: null, mapQuery: null, facebookUrl: null, youtubeUrl: null }), board: school?.board ?? null, credit };
}
export type SiteFooterData = Awaited<ReturnType<typeof siteFooter>>;

/** What the frame of any public page needs: the school's name and contacts, and its colours. */
export async function siteFrame(schoolId: number) {
  const [school, site] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, phone: true, email: true, district: true, upazila: true, addressLine: true } }),
    forSchoolSite(schoolId),
  ]);
  return { school, theme: site?.theme ?? null };
}
const forSchoolSite = (schoolId: number) => db.schoolWebsite.findFirst({ where: { schoolId }, select: { theme: true } });
