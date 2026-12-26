// T18.7–T18.10: reusing, replacing and shrinking a school's pictures, and clearing out unused files.
// The rules (what may be picked, replaced, shrunk; new names; levels) are in ./image-rules.ts.
//   - pick:    an earlier website picture is read from the storage and goes through the normal upload
//              of its new place (src/app/api/files/upload), so it is cut to that place's size and
//              becomes a file of its own — removing one place never breaks the other.
//   - replace / shrink: the new picture is stored under a new name; every column that held the old
//              name gets the new one (a gallery photo's thumbnail is made again with it); the old file
//              goes to the trash (30 days), so a mistake can be undone (it comes back as an unused file).
//   - unused: every unused file (or only those older than N days) to the trash at once.
// Every change is in the audit log.
import "server-only";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import type { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage, webpOf } from "@/server/storage/images";
import { fileOf, type FileKind } from "./file-kinds";
import { isLosslessKind, isStaffPhotoTarget, mayPick, mayReplace, mayShrink, PICK_SOURCES, PICK_TARGETS, REPLACE_SIZE, rekey, staffRank, tooSmall, worthIt, type PickTarget, type ShrinkPlan } from "./image-rules";
import { trashFile } from "./trash";
import { fileUsage, keysInUse } from "./usage";

type Delegate = { updateMany(args: object): Promise<{ count: number }> };
const model = (client: unknown, name: string) => (client as Record<string, Delegate>)[name];
const hex = () => randomBytes(6).toString("hex");
const DAY = 86_400_000;

/** A picture's pixel size; null = not a picture we can read. */
export async function pictureSize(body: Buffer) {
  try {
    const m = await sharp(body, { limitInputPixels: 40_000_000 }).metadata();
    return m.width && m.height ? { width: m.width, height: m.height } : null;
  } catch {
    return null;
  }
}

// ── pick (T18.7) ──

export const LIBRARY_PAGE = 24;

/** One page of the pictures a place may take: newest first, searchable by name or caption. */
export async function libraryPage(sdb: SchoolDb, target: PickTarget, q: string, pageAsked: number) {
  void target; // every pick target takes the same sources today (image-rules.ts); kept for when they differ
  const and: Prisma.StoredFileWhereInput[] = [{ deletedAt: null }, { kind: { in: [...PICK_SOURCES] } }];
  if (q) {
    const [slides, photos, facilities, popups, members, videos] = await Promise.all([
      sdb.siteSlide.findMany({ where: { caption: { contains: q } }, select: { imageUrl: true }, take: 200 }),
      sdb.galleryPhoto.findMany({ where: { caption: { contains: q } }, select: { imageUrl: true }, take: 200 }),
      sdb.facility.findMany({ where: { name: { contains: q }, imageUrl: { not: null } }, select: { imageUrl: true }, take: 200 }),
      sdb.sitePopup.findMany({ where: { title: { contains: q }, imageUrl: { not: null } }, select: { imageUrl: true }, take: 200 }),
      sdb.committeeMember.findMany({ where: { name: { contains: q }, photoUrl: { not: null } }, select: { photoUrl: true }, take: 200 }),
      sdb.galleryVideo.findMany({ where: { title: { contains: q }, coverUrl: { not: null } }, select: { coverUrl: true }, take: 200 }),
    ]);
    const keys = [...slides.map((r) => r.imageUrl), ...photos.map((r) => r.imageUrl), ...facilities.map((r) => r.imageUrl), ...popups.map((r) => r.imageUrl), ...members.map((r) => r.photoUrl), ...videos.map((r) => r.coverUrl)].filter((k): k is string => !!k);
    and.push({ OR: [{ key: { contains: q } }, ...(keys.length ? [{ key: { in: keys } }] : [])] });
  }
  const where: Prisma.StoredFileWhereInput = { AND: and };
  const total = await sdb.storedFile.count({ where });
  const pages = Math.max(1, Math.ceil(total / LIBRARY_PAGE));
  const page = Math.min(Math.max(1, pageAsked), pages);
  const rows = await sdb.storedFile.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * LIBRARY_PAGE, take: LIBRARY_PAGE, select: { key: true, kind: true, bytes: true, createdAt: true } });
  return { files: rows.map((r) => ({ ...r, kind: r.kind as FileKind, url: `/api/files/${r.key}` })), total, page, pages };
}

export type PickResult = { ok: true; body: Buffer; small: boolean } | { ok: false; error: "notFound" | "notAllowed" };

/** The picture behind a pick, if this place may take it (this school's, not in the trash, a website picture). */
export async function pickSource(sdb: SchoolDb, schoolId: number, key: string, target: string): Promise<PickResult> {
  const f = fileOf(key);
  if (!f || f.schoolId !== schoolId) return { ok: false, error: "notFound" };
  if (!mayPick(f.kind, target)) return { ok: false, error: "notAllowed" };
  const row = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { id: true } });
  if (!row) return { ok: false, error: "notFound" };
  const body = await getFileStore().get(key);
  if (!body) return { ok: false, error: "notFound" };
  const size = await pictureSize(body);
  if (!size) return { ok: false, error: "notFound" };
  return { ok: true, body, small: tooSmall(size, PICK_TARGETS[target as PickTarget]) };
}

// ── swap: the old file's places get the new one, the old file to the trash ──

type Swap = { oldKey: string; newKey: string; body: Buffer; thumb?: { oldKey: string; newKey: string; body: Buffer } };

async function swap(sdb: SchoolDb, schoolId: number, s: Swap, actorId: number, how: "REPLACE" | "SHRINK", now = new Date()) {
  const store = getFileStore();
  await store.put(s.newKey, s.body);
  if (s.thumb) await store.put(s.thumb.newKey, s.thumb.body);
  const old = await sdb.storedFile.findFirstOrThrow({ where: { key: s.oldKey }, select: { id: true, kind: true, bytes: true } });
  const uses = [...((await fileUsage(sdb, [s.oldKey, ...(s.thumb ? [s.thumb.oldKey] : [])])).entries())];
  await sdb.$transaction(async (tx) => {
    for (const [key, list] of uses) {
      const to = key === s.oldKey ? s.newKey : s.thumb!.newKey;
      for (const u of list) await model(tx, u.model).updateMany({ where: { id: u.id, [u.field]: key }, data: { [u.field]: to } });
    }
    await tx.storedFile.updateMany({ where: { key: { in: [s.newKey, ...(s.thumb ? [s.thumb.newKey] : [])] } }, data: { uploadedById: actorId } });
    // the old file (and its thumbnail) wait in the trash; restored, they come back unused
    await tx.storedFile.updateMany({ where: { key: s.oldKey, deletedAt: null }, data: { deletedAt: now, deletedById: actorId, trashedFrom: { spots: [], rows: [], pair: s.thumb?.oldKey ?? null } } });
    if (s.thumb) await tx.storedFile.updateMany({ where: { key: s.thumb.oldKey, deletedAt: null }, data: { deletedAt: now, deletedById: actorId, trashedFrom: { spots: [], rows: [], pair: s.oldKey } } });
    await audit(tx, {
      schoolId, userId: actorId, action: how, entity: "StoredFile", entityId: old.id,
      before: { file: s.oldKey, kind: old.kind, bytes: old.bytes },
      after: { file: s.newKey, kind: old.kind, bytes: s.body.length, places: uses.reduce((n, [, l]) => n + l.length, 0) },
    });
  });
}

// ── replace (T18.8) ──

export type ReplaceResult = { ok: true; key: string; places: number } | { ok: false; error: "notFound" | "notReplaceable" | "notImage" | "tooBig" };

/** A new picture for this file, in every place it is used, at this kind's size. */
export async function replaceFile(sdb: SchoolDb, schoolId: number, key: string, upload: Buffer, actorId: number): Promise<ReplaceResult> {
  const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { kind: true } });
  if (!file) return { ok: false, error: "notFound" };
  if (!mayReplace(file.kind)) return { ok: false, error: "notReplaceable" };
  const cleaned = await cleanImage(upload, REPLACE_SIZE[file.kind as FileKind]!);
  if (!cleaned.ok) return { ok: false, error: cleaned.error };
  let thumb: Swap["thumb"];
  if (file.kind === "galleryPhoto") {
    const row = await sdb.galleryPhoto.findFirst({ where: { imageUrl: key }, select: { thumbUrl: true } });
    if (row?.thumbUrl) {
      const t = await cleanImage(upload, "thumb");
      if (!t.ok) return { ok: false, error: t.error };
      thumb = { oldKey: row.thumbUrl, newKey: rekey(row.thumbUrl, hex()), body: t.data };
    }
  }
  const newKey = rekey(key, hex());
  await swap(sdb, schoolId, { oldKey: key, newKey, body: cleaned.data, thumb }, actorId, "REPLACE");
  const places = (await fileUsage(sdb, [newKey])).get(newKey)?.length ?? 0;
  return { ok: true, key: newKey, places };
}

// ── shrink (T18.9) ──

/** The smaller picture for this plan (never larger in pixels; a logo or signature stays lossless). */
const MIN_SHRINK_SIDE = 400;

async function shrunk(body: Buffer, kind: string, plan: ShrinkPlan): Promise<Buffer | null> {
  try {
    const resized = await sharp(body, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: plan.maxSide, height: plan.maxSide, fit: "inside", withoutEnlargement: true })
      .toBuffer();
    if (isLosslessKind(kind)) return await sharp(resized).webp({ lossless: true, effort: 6 }).toBuffer();
    const flat = await sharp(resized).flatten({ background: "#ffffff" }).toBuffer();
    const cap = plan.capBytes ?? undefined;
    let out = await webpOf(flat, { quality: plan.quality, cap });
    // A KB limit that even the lowest quality can't meet: make the picture smaller step by step
    // (15% each time, never below 400 px on its long side) until it fits.
    let { width = 0, height = 0 } = await sharp(flat).metadata();
    while (cap !== undefined && out.length > cap && Math.max(width, height) * 0.85 >= MIN_SHRINK_SIDE) {
      width = Math.round(width * 0.85);
      height = Math.round(height * 0.85);
      out = await webpOf(await sharp(flat).resize({ width, height, fit: "inside" }).toBuffer(), { quality: plan.quality, cap });
    }
    return out;
  } catch {
    return null;
  }
}

export type ShrinkPreview = { ok: true; before: number; after: number; worth: boolean; picture: string | null } | { ok: false; error: "notFound" | "notShrinkable" };

/** What shrinking one file would give (nothing saved); `picture` = the result, to look at (one file only). */
export async function shrinkPreview(sdb: SchoolDb, key: string, plan: ShrinkPlan, withPicture: boolean): Promise<ShrinkPreview> {
  const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { kind: true } });
  if (!file) return { ok: false, error: "notFound" };
  if (!mayShrink(file.kind, key)) return { ok: false, error: "notShrinkable" };
  const body = await getFileStore().get(key);
  const out = body && (await shrunk(body, file.kind, plan));
  if (!body || !out) return { ok: false, error: "notShrinkable" };
  return { ok: true, before: body.length, after: out.length, worth: worthIt(body.length, out.length), picture: withPicture ? `data:image/webp;base64,${out.toString("base64")}` : null };
}

/** Shrink these files: each kept only when it got at least 5% smaller. How many changed, skipped, and the bytes saved. */
export async function shrinkFiles(sdb: SchoolDb, schoolId: number, keys: readonly string[], plan: ShrinkPlan, actorId: number) {
  let done = 0;
  let skipped = 0;
  let saved = 0;
  for (const key of keys) {
    const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { kind: true } });
    const body = file && mayShrink(file.kind, key) ? await getFileStore().get(key) : null;
    const out = body && (await shrunk(body, file!.kind, plan));
    if (!body || !out || !worthIt(body.length, out.length)) {
      skipped++;
      continue;
    }
    await swap(sdb, schoolId, { oldKey: key, newKey: rekey(key, hex()), body: out }, actorId, "SHRINK");
    done++;
    saved += body.length - out.length;
  }
  return { done, skipped, saved };
}

// ── unused (T18.10) ──

/** The unused files of these kinds (optionally only those older than `days`): how many, how big. */
export async function unusedFiles(sdb: SchoolDb, kinds: readonly FileKind[], days: number | null, now = new Date()) {
  if (!kinds.length) return { keys: [] as string[], count: 0, bytes: 0 };
  const used = await keysInUse(sdb);
  const rows = await sdb.storedFile.findMany({
    where: { deletedAt: null, kind: { in: [...kinds] }, ...(days ? { createdAt: { lt: new Date(now.getTime() - days * DAY) } } : {}) },
    select: { key: true, bytes: true },
  });
  const unused = rows.filter((r) => !used.has(r.key));
  return { keys: unused.map((r) => r.key), count: unused.length, bytes: unused.reduce((s, r) => s + r.bytes, 0) };
}

/** Every unused file of these kinds (older than `days`, if given) to the trash. */
export async function trashUnused(sdb: SchoolDb, schoolId: number, kinds: readonly FileKind[], days: number | null, actorId: number, now = new Date()) {
  const { keys } = await unusedFiles(sdb, kinds, days, now);
  let n = 0;
  let bytes = 0;
  for (const key of keys) {
    const f = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { bytes: true } });
    if (f && (await trashFile(sdb, schoolId, key, actorId, now)).ok) {
      n++;
      bytes += f.bytes;
    }
  }
  return { n, bytes };
}

// ── T18.11: a teacher's profile photo, copied to a website place ──

/** Staff now working who have a profile photo, head first (staffRank), searchable by name or title. */
export async function staffPhotos(sdb: SchoolDb, q: string) {
  const rows = await sdb.staff.findMany({
    where: { isActive: true, photoUrl: { not: null }, ...(q ? { OR: [{ nameBn: { contains: q } }, { nameEn: { contains: q } }, { designation: { contains: q } }] } : {}) },
    select: { id: true, nameBn: true, nameEn: true, designation: true, category: true, photoUrl: true },
    take: 300,
  });
  return rows
    .map((r) => ({ ...r, rank: staffRank(r.designation, r.category) }))
    .sort((a, b) => a.rank - b.rank || (a.nameBn ?? a.nameEn).localeCompare(b.nameBn ?? b.nameEn, "bn"));
}

/** The photo's bytes, for a place that may take one; only a working staff member's, only this school's. */
export async function staffPhotoSource(sdb: SchoolDb, schoolId: number, staffId: number, target: string): Promise<{ ok: true; body: Buffer; staff: { id: number; name: string } } | { ok: false; error: "notFound" | "notAllowed" }> {
  if (!isStaffPhotoTarget(target)) return { ok: false, error: "notAllowed" };
  const s = await sdb.staff.findFirst({ where: { id: staffId, isActive: true }, select: { id: true, nameBn: true, nameEn: true, photoUrl: true } });
  if (!s?.photoUrl || fileOf(s.photoUrl)?.schoolId !== schoolId) return { ok: false, error: "notFound" };
  const body = await getFileStore().get(s.photoUrl);
  if (!body) return { ok: false, error: "notFound" };
  return { ok: true, body, staff: { id: s.id, name: s.nameBn || s.nameEn } };
}
