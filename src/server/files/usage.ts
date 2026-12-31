// Where a school's files are used (T18.1): every column that holds a file's key. Looked up live,
// so the answer is never stale; a file no row points at is unused. The rows are read through
// `sdb` (one school); the school's own row by its id.
import "server-only";
import type { SchoolDb } from "@/server/db/school-db";

/** Every place a key is kept: the table, the column, and what it is there (the file manager's words). */
export const FILE_FIELDS = [
  { model: "school", field: "logoUrl", place: "logo" },
  { model: "school", field: "signatureUrl", place: "signature" },
  { model: "student", field: "photoUrl", place: "studentPhoto" },
  { model: "staff", field: "photoUrl", place: "staffPhoto" },
  { model: "staffDocument", field: "fileKey", place: "staffDocument" },
  { model: "notice", field: "attachmentUrl", place: "noticePdf" },
  { model: "homework", field: "fileKey", place: "homeworkFile" },
  { model: "admissionApplication", field: "photoKey", place: "applicantPhoto" },
  { model: "admissionDocument", field: "fileKey", place: "admissionDocument" },
  { model: "studentEntry", field: "photoKey", place: "entryPhoto" }, // T28
  { model: "schoolWebsite", field: "headPhotoUrl", place: "siteHead" },
  { model: "schoolWebsite", field: "chairPhotoUrl", place: "siteChair" },
  { model: "siteSlide", field: "imageUrl", place: "siteSlide" },
  { model: "committeeMember", field: "photoUrl", place: "siteMember" },
  { model: "galleryPhoto", field: "imageUrl", place: "galleryPhoto" },
  { model: "galleryPhoto", field: "thumbUrl", place: "galleryThumb" },
  { model: "facility", field: "imageUrl", place: "siteFacility" },
  { model: "sitePopup", field: "imageUrl", place: "sitePopup" },
  { model: "galleryVideo", field: "coverUrl", place: "siteVideo" }, // T26.4
  { model: "expense", field: "voucherKey", place: "expenseVoucher" },
] as const;
export type FileField = (typeof FILE_FIELDS)[number];
export type Use = { model: FileField["model"]; field: string; place: FileField["place"]; id: number };

type Delegate = { findMany(args: object): Promise<({ id: number } & Record<string, unknown>)[]> };

/** For these keys (one school's), where each is used; a key missing from the map is unused. */
export async function fileUsage(sdb: SchoolDb, keys: readonly string[]): Promise<Map<string, Use[]>> {
  const out = new Map<string, Use[]>();
  if (!keys.length) return out;
  for (const f of FILE_FIELDS) {
    const delegate = (sdb as unknown as Record<string, Delegate>)[f.model];
    for (let i = 0; i < keys.length; i += 1000) {
      const rows = await delegate.findMany({ where: { [f.field]: { in: keys.slice(i, i + 1000) } }, select: { id: true, [f.field]: true } });
      for (const r of rows) {
        const key = r[f.field] as string;
        out.set(key, [...(out.get(key) ?? []), { model: f.model, field: f.field, place: f.place, id: r.id }]);
      }
    }
  }
  return out;
}

/** Every key the school's rows point at (the backfill and the unused count). */
export async function keysInUse(sdb: SchoolDb): Promise<Set<string>> {
  const out = new Set<string>();
  for (const f of FILE_FIELDS) {
    const delegate = (sdb as unknown as Record<string, Delegate>)[f.model];
    const rows = await delegate.findMany({ where: { [f.field]: { startsWith: "schools/" } }, select: { id: true, [f.field]: true } });
    for (const r of rows) out.add(r[f.field] as string);
  }
  return out;
}

/** A school's files at a glance: how many, how big, by kind; and how many no row points at. */
export async function fileSummary(sdb: SchoolDb) {
  const [byKind, used, files] = await Promise.all([
    sdb.storedFile.groupBy({ by: ["kind"], where: { deletedAt: null }, _count: { _all: true }, _sum: { bytes: true } }),
    keysInUse(sdb),
    sdb.storedFile.findMany({ where: { deletedAt: null }, select: { key: true, bytes: true } }),
  ]);
  const unused = files.filter((f) => !used.has(f.key));
  return {
    count: files.length,
    bytes: files.reduce((s, f) => s + f.bytes, 0),
    unused: { count: unused.length, bytes: unused.reduce((s, f) => s + f.bytes, 0) },
    byKind: byKind.map((k) => ({ kind: k.kind, count: k._count._all, bytes: k._sum.bytes ?? 0 })).sort((a, b) => b.bytes - a.bytes),
  };
}
