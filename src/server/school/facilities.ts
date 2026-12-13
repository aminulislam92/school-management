// The school's facilities on its website (T6.8): the playground, labs, library, computer lab …
// each with a name, a few lines and a public 4:3 picture, in the school's order. Every change is audited.
import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";

export const MAX_FACILITIES = 20;

export const FacilityInput = z.object({
  name: z.string().trim().min(2, { message: "name" }).max(80, { message: "name" }),
  description: z.string().trim().max(600, { message: "tooLong" }).transform((s) => s || null),
});
export type FacilityInput = z.infer<typeof FacilityInput>;
export const parseFacilityForm = (f: FormData) => FacilityInput.safeParse({ name: String(f.get("name") ?? ""), description: String(f.get("description") ?? "") });

const select = { id: true, name: true, description: true, imageUrl: true } as const;

export function listFacilities(sdb: SchoolDb) {
  return sdb.facility.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select });
}
export type FacilityRow = Awaited<ReturnType<typeof listFacilities>>[number];

/** Does the home page's row move by itself? (on unless the school switched it off) */
export async function facilitiesAuto(sdb: SchoolDb): Promise<boolean> {
  return (await sdb.schoolWebsite.findFirst({ select: { facilitiesAuto: true } }))?.facilitiesAuto ?? true;
}

/** Switch the home page row's moving on or off; audited. */
export async function setFacilitiesAuto(sdb: SchoolDb, schoolId: number, on: boolean, actorId: number) {
  const before = await sdb.schoolWebsite.findFirst({ select: { facilitiesAuto: true } });
  if ((before?.facilitiesAuto ?? true) === on) return { changed: false };
  await sdb.$transaction(async (tx) => {
    if (before) await tx.schoolWebsite.updateMany({ data: { facilitiesAuto: on } });
    else await tx.schoolWebsite.create({ data: { schoolId, facilitiesAuto: on } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SchoolWebsite", entityId: schoolId, before: { facilitiesAuto: before?.facilitiesAuto ?? true }, after: { facilitiesAuto: on } });
  });
  return { changed: true };
}

export async function addFacility(sdb: SchoolDb, schoolId: number, input: FacilityInput, actorId: number): Promise<{ ok: true; id: number } | { ok: false; error: "tooMany" }> {
  return sdb.$transaction(async (tx) => {
    if ((await tx.facility.count()) >= MAX_FACILITIES) return { ok: false as const, error: "tooMany" as const };
    const last = await tx.facility.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const f = await tx.facility.create({ data: { schoolId, ...input, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "Facility", entityId: f.id, after: input });
    return { ok: true as const, id: f.id };
  });
}

export async function updateFacility(sdb: SchoolDb, schoolId: number, id: number, input: FacilityInput, actorId: number) {
  const before = await sdb.facility.findFirst({ where: { id }, select });
  if (!before) return;
  await sdb.$transaction(async (tx) => {
    await tx.facility.updateMany({ where: { id }, data: input });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Facility", entityId: id, before: { name: before.name, description: before.description }, after: input });
  });
}

export async function removeFacility(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const f = await sdb.facility.findFirst({ where: { id }, select });
  if (!f) return;
  await sdb.$transaction(async (tx) => {
    await tx.facility.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "Facility", entityId: id, before: { name: f.name } });
  });
  if (f.imageUrl) await getFileStore().delete(f.imageUrl).catch(() => {});
}

/** One place up (-1) or down (1); the order is written out again as 0, 1, 2 … */
export async function moveFacility(sdb: SchoolDb, schoolId: number, id: number, step: -1 | 1, actorId: number) {
  const rows = await listFacilities(sdb);
  const at = rows.findIndex((x) => x.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= rows.length) return;
  [rows[at], rows[to]] = [rows[to], rows[at]];
  await sdb.$transaction(async (tx) => {
    for (const [i, x] of rows.entries()) await tx.facility.updateMany({ where: { id: x.id }, data: { sortOrder: i } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Facility", entityId: id, before: { position: at + 1 }, after: { position: to + 1 } });
  });
}

/** A facility's picture: cut to 4:3, public; the old one removed. */
export async function setFacilityImage(sdb: SchoolDb, schoolId: number, id: number, upload: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" }> {
  const f = await sdb.facility.findFirst({ where: { id }, select });
  if (!f) return { ok: false, error: "notFound" };
  const cleaned = await cleanImage(upload, "facility");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  const key = `schools/${schoolId}/site-facility-${randomBytes(6).toString("hex")}.${cleaned.ext}`; // "site-": public
  await store.put(key, cleaned.data);
  await sdb.$transaction(async (tx) => {
    await tx.facility.updateMany({ where: { id }, data: { imageUrl: key } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "Facility", entityId: id, before: { imageUrl: f.imageUrl }, after: { imageUrl: key } });
  });
  if (f.imageUrl) await store.delete(f.imageUrl).catch(() => {});
  return { ok: true, key };
}
