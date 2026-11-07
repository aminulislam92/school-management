// The school's public home page (T6.8): what the admin writes (/admin/settings/website) and
// what visitors see (/ on the school's site). The page shows only public things: the school's
// profile, the admin's own text and pictures, notices marked "on the website", counts, and
// staff names and designations (never their private photos or phone numbers).
import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import type { WebsiteInput } from "./website-schema";

export * from "./website-schema";

export type WebsiteImage = "banner" | "head";
const FIELD = { banner: "bannerUrl", head: "headPhotoUrl" } as const;

export function getWebsite(sdb: SchoolDb) {
  return sdb.schoolWebsite.findFirst({
    select: { theme: true, tagline: true, about: true, foundedYear: true, bannerUrl: true, headName: true, headTitle: true, headMessage: true, headPhotoUrl: true, showTeachers: true, showStats: true },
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
const pick = (w: Partial<WebsiteInput>) => ({ theme: w.theme, tagline: w.tagline, about: w.about, foundedYear: w.foundedYear, headName: w.headName, headTitle: w.headTitle, headMessage: w.headMessage, showTeachers: w.showTeachers, showStats: w.showStats });

/** Cleans and stores the banner (16:9) or the head's photo (3:4), then removes the old file. */
export async function setWebsiteImage(sdb: SchoolDb, schoolId: number, kind: WebsiteImage, upload: Buffer, actorId: number) {
  const cleaned = await cleanImage(upload, kind === "banner" ? "banner" : "photo");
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

// ── What visitors see ─────────────────────────────────────────────────

const publicNotice = { onWebsite: true, publishedAt: { not: null } } as const;

export async function publicHome(sdb: SchoolDb, schoolId: number, now: Date) {
  const [site, school, notices, students, staffCount, classes, staff] = await Promise.all([
    getWebsite(sdb),
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, board: true, phone: true, email: true, district: true, upazila: true, addressLine: true, levels: true } }),
    sdb.notice.findMany({ where: { ...publicNotice, publishedAt: { lte: now } }, orderBy: { publishedAt: "desc" }, take: 6, select: { id: true, title: true, publishedAt: true, attachmentUrl: true } }),
    sdb.student.count({ where: { status: "ACTIVE" } }),
    sdb.staff.count({ where: { isActive: true } }),
    sdb.schoolClass.count({ where: { isActive: true } }),
    sdb.staff.findMany({ where: { isActive: true }, orderBy: [{ joiningDate: "asc" }, { id: "asc" }], take: 24, select: { id: true, nameBn: true, nameEn: true, designation: true } }),
  ]);
  return { site, school, notices, stats: { students, staff: staffCount, classes }, staff, thisYear: Number(now.toLocaleString("en-US", { year: "numeric", timeZone: "Asia/Dhaka" })) };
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

/** What the frame of any public page needs: the school's name and contacts, and its colours. */
export async function siteFrame(schoolId: number) {
  const [school, site] = await Promise.all([
    db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { nameBn: true, nameEn: true, logoUrl: true, eiin: true, phone: true, email: true, district: true, upazila: true, addressLine: true } }),
    forSchoolSite(schoolId),
  ]);
  return { school, theme: site?.theme ?? null };
}
const forSchoolSite = (schoolId: number) => db.schoolWebsite.findFirst({ where: { schoolId }, select: { theme: true } });
