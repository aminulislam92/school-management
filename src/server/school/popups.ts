// The website's pop-up messages (T20.1), for the admin: add, change, switch on/off, order, a
// picture (public WebP, through /api/files/upload kind sitePopup), remove. At most MAX_POPUPS.
// Every change is audited (readable: the title, the dates in Dhaka time).
import "server-only";
import { randomBytes } from "node:crypto";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { MAX_POPUPS, popupLocalInput, type PopupInput } from "./popup-rules";

const select = { id: true, title: true, body: true, imageUrl: true, linkLabel: true, linkUrl: true, startsAt: true, endsAt: true, isActive: true, autoCloseSec: true, everyPage: true, updatedAt: true } as const;

export function listPopups(sdb: SchoolDb) {
  return sdb.sitePopup.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select });
}
export type PopupRow = Awaited<ReturnType<typeof listPopups>>[number];

/** The audit log's words: dates as the admin typed them (Dhaka time). */
const readable = (p: Partial<PopupInput>) => ({ ...p, startsAt: p.startsAt === undefined ? undefined : popupLocalInput(p.startsAt), endsAt: p.endsAt === undefined ? undefined : popupLocalInput(p.endsAt) });

export async function addPopup(sdb: SchoolDb, schoolId: number, input: PopupInput, actorId: number): Promise<{ ok: true; id: number } | { ok: false; error: "tooMany" }> {
  return sdb.$transaction(async (tx) => {
    if ((await tx.sitePopup.count()) >= MAX_POPUPS) return { ok: false as const, error: "tooMany" as const };
    const last = await tx.sitePopup.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
    const p = await tx.sitePopup.create({ data: { schoolId, ...input, sortOrder: (last?.sortOrder ?? -1) + 1 } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "SitePopup", entityId: p.id, after: readable(input) });
    return { ok: true as const, id: p.id };
  });
}

export async function updatePopup(sdb: SchoolDb, schoolId: number, id: number, input: PopupInput, actorId: number) {
  const before = await sdb.sitePopup.findFirst({ where: { id }, select });
  if (!before) return false;
  await sdb.$transaction(async (tx) => {
    await tx.sitePopup.updateMany({ where: { id }, data: input });
    const { id: _id, imageUrl: _img, updatedAt: _at, ...was } = before;
    void _id; void _img; void _at;
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SitePopup", entityId: id, before: readable(was), after: readable(input) });
  });
  return true;
}

export async function setPopupActive(sdb: SchoolDb, schoolId: number, id: number, on: boolean, actorId: number) {
  const p = await sdb.sitePopup.findFirst({ where: { id }, select: { title: true, isActive: true } });
  if (!p || p.isActive === on) return;
  await sdb.$transaction(async (tx) => {
    await tx.sitePopup.updateMany({ where: { id }, data: { isActive: on } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SitePopup", entityId: id, before: { title: p.title, isActive: p.isActive }, after: { title: p.title, isActive: on } });
  });
}

export async function removePopup(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const p = await sdb.sitePopup.findFirst({ where: { id }, select });
  if (!p) return;
  await sdb.$transaction(async (tx) => {
    await tx.sitePopup.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "SitePopup", entityId: id, before: { title: p.title } });
  });
  if (p.imageUrl) await getFileStore().delete(p.imageUrl).catch(() => {});
}

/** One place up (-1) or down (1): the first switched-on one is the one visitors see. */
export async function movePopup(sdb: SchoolDb, schoolId: number, id: number, step: -1 | 1, actorId: number) {
  const rows = await listPopups(sdb);
  const at = rows.findIndex((x) => x.id === id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= rows.length) return;
  [rows[at], rows[to]] = [rows[to], rows[at]];
  await sdb.$transaction(async (tx) => {
    for (const [i, x] of rows.entries()) await tx.sitePopup.updateMany({ where: { id: x.id }, data: { sortOrder: i } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SitePopup", entityId: id, before: { position: at + 1 }, after: { position: to + 1 } });
  });
}

/** The pop-up's picture: shrunk to WebP (whole, no crop), public; the old one removed. */
export async function setPopupImage(sdb: SchoolDb, schoolId: number, id: number, upload: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" }> {
  const p = await sdb.sitePopup.findFirst({ where: { id }, select });
  if (!p) return { ok: false, error: "notFound" };
  const cleaned = await cleanImage(upload, "popup");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  const key = `schools/${schoolId}/site-popup-${randomBytes(6).toString("hex")}.${cleaned.ext}`; // "site-": public
  await store.put(key, cleaned.data);
  await sdb.$transaction(async (tx) => {
    await tx.sitePopup.updateMany({ where: { id }, data: { imageUrl: key } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SitePopup", entityId: id, before: { title: p.title, imageUrl: p.imageUrl }, after: { title: p.title, imageUrl: key } });
  });
  if (p.imageUrl) await store.delete(p.imageUrl).catch(() => {});
  return { ok: true, key };
}

/** The picture taken off (the pop-up stays, text only). */
export async function removePopupImage(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const p = await sdb.sitePopup.findFirst({ where: { id }, select });
  if (!p?.imageUrl) return;
  await sdb.$transaction(async (tx) => {
    await tx.sitePopup.updateMany({ where: { id }, data: { imageUrl: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "SitePopup", entityId: id, before: { title: p.title, imageUrl: p.imageUrl }, after: { title: p.title, imageUrl: null } });
  });
  await getFileStore().delete(p.imageUrl).catch(() => {});
}
