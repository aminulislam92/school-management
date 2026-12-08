// Deleting files from the file manager (T18.4). A file is moved to the trash, not deleted: every
// place that used it lets go of it (a photo's column is emptied; a slide, a gallery photo or a staff
// document — rows that are nothing but the file — are taken out, their data kept), and the file
// stays in the storage for 30 days, still counting toward the plan's limit. Restoring puts it back
// where it was if that place is still empty (a new photo uploaded meanwhile wins), otherwise it
// comes back as an unused file. The nightly job (/api/cron/files-purge) deletes for good what has
// been in the trash 30 days. A gallery photo and its thumbnail go and come back together.
// Every move is in the audit log (readable: the kind, the places by name).
import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/server/audit";
import { forSchool, type SchoolDb } from "@/server/db/school-db";
import { MAX_PHOTOS } from "@/server/school/gallery-schema";
import { MAX_SLIDES } from "@/server/school/website";
import { MAX_STAFF_DOCS } from "@/server/staff/documents";
import { getFileStore } from "@/server/storage";
import { fileUsage, type Use } from "./usage";

export const TRASH_DAYS = 30;
const DAY = 86_400_000;

/** A column that held the key (emptied; filled again on restore if still empty). */
type Spot = { model: Use["model"]; field: string; id: number; key: string };
/** A row that is only the file (taken out; made again on restore). */
type Row = { model: "siteSlide" | "galleryPhoto" | "staffDocument"; data: Record<string, unknown> };
export type TrashedFrom = { spots: Spot[]; rows: Row[]; pair: string | null };
const ROW_MODELS = new Set<string>(["siteSlide", "galleryPhoto", "staffDocument"]);
const DATES: Record<Row["model"], string[]> = { siteSlide: ["createdAt"], galleryPhoto: ["takenOn", "createdAt"], staffDocument: ["createdAt"] };

type Delegate = {
  updateMany(args: object): Promise<{ count: number }>;
  findFirst(args: object): Promise<Record<string, unknown> | null>;
  deleteMany(args: object): Promise<{ count: number }>;
  create(args: object): Promise<unknown>;
  count(args?: object): Promise<number>;
};
const model = (client: unknown, name: string) => (client as Record<string, Delegate>)[name];
const asTrashed = (v: Prisma.JsonValue | null): TrashedFrom => {
  const o = (v ?? {}) as Partial<TrashedFrom>;
  return { spots: o.spots ?? [], rows: o.rows ?? [], pair: o.pair ?? null };
};
/** Places, for the audit log: "studentPhoto #12". */
const placesOf = (uses: { place: string; id: number }[]) => uses.map((u) => `${u.place} #${u.id}`).join(", ") || "—";

export type TrashResult = { ok: true } | { ok: false; error: "notFound" };

/** Into the trash: the places let go of it; the file (and a gallery pair) stays 30 days. */
export async function trashFile(sdb: SchoolDb, schoolId: number, key: string, actorId: number, now = new Date()): Promise<TrashResult> {
  const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: null }, select: { id: true, key: true, kind: true, bytes: true } });
  if (!file) return { ok: false, error: "notFound" };
  const uses = (await fileUsage(sdb, [key])).get(key) ?? [];
  // A gallery photo is two files (the whole picture and its thumbnail): both go.
  const gallery = uses.find((u) => u.model === "galleryPhoto");
  const galleryRow = gallery ? await sdb.galleryPhoto.findFirst({ where: { id: gallery.id }, select: { imageUrl: true, thumbUrl: true } }) : null;
  const pair = galleryRow ? (galleryRow.imageUrl === key ? galleryRow.thumbUrl : galleryRow.imageUrl) : null;

  await sdb.$transaction(async (tx) => {
    const from: TrashedFrom = { spots: [], rows: [], pair };
    const done = new Set<string>();
    for (const u of uses) {
      if (ROW_MODELS.has(u.model)) {
        if (done.has(`${u.model}:${u.id}`)) continue;
        done.add(`${u.model}:${u.id}`);
        const row = await model(tx, u.model).findFirst({ where: { id: u.id } });
        if (!row) continue;
        await model(tx, u.model).deleteMany({ where: { id: u.id } });
        from.rows.push({ model: u.model as Row["model"], data: row });
      } else {
        const r = await model(tx, u.model).updateMany({ where: { id: u.id, [u.field]: key }, data: { [u.field]: null } });
        if (r.count) from.spots.push({ model: u.model, field: u.field, id: u.id, key });
      }
    }
    const trashedFrom = JSON.parse(JSON.stringify(from)) as Prisma.InputJsonValue;
    await tx.storedFile.updateMany({ where: { key, deletedAt: null }, data: { deletedAt: now, deletedById: actorId, trashedFrom } });
    if (pair) await tx.storedFile.updateMany({ where: { key: pair, deletedAt: null }, data: { deletedAt: now, deletedById: actorId, trashedFrom: { spots: [], rows: [], pair: key } } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "StoredFile", entityId: file.id, before: { file: file.key, kind: file.kind, bytes: file.bytes, usedIn: placesOf(uses), ...(pair ? { pair } : {}) } });
  });
  return { ok: true };
}

export type RestoreResult = { ok: true; placed: number; places: number } | { ok: false; error: "notFound" };

/** Out of the trash: back where it was where that place is still empty; otherwise unused. */
export async function restoreFile(sdb: SchoolDb, schoolId: number, key: string, actorId: number): Promise<RestoreResult> {
  const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: { not: null } }, select: { id: true, key: true, kind: true, trashedFrom: true } });
  if (!file) return { ok: false, error: "notFound" };
  const first = asTrashed(file.trashedFrom);
  const keys = [key, ...(first.pair ? [first.pair] : [])];
  const all = await sdb.storedFile.findMany({ where: { key: { in: keys }, deletedAt: { not: null } }, select: { key: true, trashedFrom: true } });
  const spots = all.flatMap((f) => asTrashed(f.trashedFrom).spots);
  const rows = all.flatMap((f) => asTrashed(f.trashedFrom).rows);

  const placed = await sdb.$transaction(async (tx) => {
    let n = 0;
    for (const s of spots) {
      const r = await model(tx, s.model).updateMany({ where: { id: s.id, [s.field]: null }, data: { [s.field]: s.key } });
      n += r.count ? 1 : 0;
    }
    for (const r of rows) {
      if (!(await roomFor(tx, r))) continue;
      const data = { ...r.data };
      for (const d of DATES[r.model]) if (typeof data[d] === "string") data[d] = new Date(data[d] as string);
      try {
        await model(tx, r.model).create({ data });
        n += 1;
      } catch {
        // the old id taken or the parent gone: it comes back as an unused file
      }
    }
    await tx.storedFile.updateMany({ where: { key: { in: all.map((f) => f.key) } }, data: { deletedAt: null, deletedById: null, trashedFrom: Prisma.DbNull } });
    await audit(tx, { schoolId, userId: actorId, action: "RESTORE", entity: "StoredFile", entityId: file.id, after: { file: file.key, kind: file.kind, placedBack: n, places: spots.length + rows.length } });
    return n;
  });
  return { ok: true, placed, places: spots.length + rows.length };
}

/** Is there still room for a row that is made again (the same limits as an upload)? */
async function roomFor(tx: unknown, r: Row) {
  if (r.model === "siteSlide") return (await model(tx, "siteSlide").count()) < MAX_SLIDES;
  if (r.model === "galleryPhoto") return (await model(tx, "galleryPhoto").count()) < MAX_PHOTOS;
  const staffId = Number(r.data.staffId);
  return Boolean(await model(tx, "staff").findFirst({ where: { id: staffId } })) && (await model(tx, "staffDocument").count({ where: { staffId } })) < MAX_STAFF_DOCS;
}

/** Gone for good: from the storage (the register row goes with it) and the audit log says so. */
async function purge(sdb: SchoolDb, schoolId: number, file: { id: number; key: string; kind: string; bytes: number }, actorId: number | null) {
  try {
    await getFileStore().delete(file.key);
  } catch (e) {
    console.warn(`[files] couldn't delete ${file.key} from the storage: ${e instanceof Error ? e.message : e}`);
  }
  await sdb.storedFile.deleteMany({ where: { key: file.key } }); // also when the storage had lost it already
  await audit(sdb, { schoolId, userId: actorId, action: "PURGE", entity: "StoredFile", entityId: file.id, before: { file: file.key, kind: file.kind, bytes: file.bytes } });
}

/** "Delete for good now" from the trash (frees the space at once); a gallery pair together. */
export async function purgeFile(sdb: SchoolDb, schoolId: number, key: string, actorId: number): Promise<TrashResult> {
  const file = await sdb.storedFile.findFirst({ where: { key, deletedAt: { not: null } }, select: { id: true, key: true, kind: true, bytes: true, trashedFrom: true } });
  if (!file) return { ok: false, error: "notFound" };
  const pair = asTrashed(file.trashedFrom).pair;
  const both = await sdb.storedFile.findMany({ where: { key: { in: [key, ...(pair ? [pair] : [])] }, deletedAt: { not: null } }, select: { id: true, key: true, kind: true, bytes: true } });
  for (const f of both) await purge(sdb, schoolId, f, actorId);
  return { ok: true };
}

/** The nightly job: files in the trash for 30 days are deleted for good (every school). */
export async function runFilePurge(now = new Date(), only?: readonly number[]) {
  const before = new Date(now.getTime() - TRASH_DAYS * DAY);
  const files = await db.storedFile.findMany({
    where: { deletedAt: { lt: before }, ...(only ? { schoolId: { in: [...only] } } : {}) },
    select: { id: true, schoolId: true, key: true, kind: true, bytes: true },
    orderBy: { id: "asc" },
    take: 2000,
  });
  const report = new Map<number, { purged: number; bytes: number }>();
  for (const f of files) {
    const sdb = forSchool(f.schoolId);
    // Something points at it again (a restore of another file put it back)? Then it isn't trash.
    if ((await fileUsage(sdb, [f.key])).has(f.key)) {
      await sdb.storedFile.updateMany({ where: { key: f.key }, data: { deletedAt: null, deletedById: null } });
      continue;
    }
    await purge(sdb, f.schoolId, f, null);
    const r = report.get(f.schoolId) ?? { purged: 0, bytes: 0 };
    report.set(f.schoolId, { purged: r.purged + 1, bytes: r.bytes + f.bytes });
  }
  return { schools: [...report].map(([schoolId, r]) => ({ schoolId, ...r })) };
}

// ── Many at once (the file manager's ticked rows) ───────────────────────

/** Many to the trash; a gallery pair counts once (its other half went with it). */
export async function trashMany(sdb: SchoolDb, schoolId: number, keys: readonly string[], actorId: number) {
  let n = 0;
  for (const key of keys) if ((await trashFile(sdb, schoolId, key, actorId)).ok) n++;
  return n;
}

/** Many back: how many returned, and how many of those as unused files (place taken, or unused before). */
export async function restoreMany(sdb: SchoolDb, schoolId: number, keys: readonly string[], actorId: number) {
  let n = 0;
  let unused = 0;
  for (const key of keys) {
    const r = await restoreFile(sdb, schoolId, key, actorId);
    if (!r.ok) continue; // a gallery pair already came back with its other half
    n++;
    if (r.placed < r.places || r.places === 0) unused++;
  }
  return { n, unused };
}

/** Many deleted for good now. */
export async function purgeMany(sdb: SchoolDb, schoolId: number, keys: readonly string[], actorId: number) {
  let n = 0;
  for (const key of keys) if ((await purgeFile(sdb, schoolId, key, actorId)).ok) n++;
  return n;
}

/** Days left before the nightly job deletes it (0: tonight). */
export const daysLeft = (deletedAt: Date, now: Date) => Math.max(0, TRASH_DAYS - Math.floor((now.getTime() - deletedAt.getTime()) / DAY));

/** A trashed file's key, refused on the public address (the site no longer shows it). */
export async function isTrashed(key: string) {
  return Boolean(await db.storedFile.findFirst({ where: { key, deletedAt: { not: null } }, select: { id: true } }));
}
