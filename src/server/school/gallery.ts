// The school website's gallery (T6.8): photos (kept whole + a 4:3 thumbnail, both public, an
// optional album and caption, the day it was taken) and videos — YouTube by id, Facebook videos and
// reels by number and link (T26.2), with an optional cover picture; we keep no video files. Newest
// first. Every change is audited.
import "server-only";
import { randomBytes } from "node:crypto";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { cleanImage } from "@/server/storage/images";
import { isVertical, MAX_PHOTOS, MAX_VIDEOS, type PhotoMeta, type VideoInput } from "./gallery-schema";

const newest = [{ takenOn: "desc" as const }, { id: "desc" as const }];
const photoSelect = { id: true, imageUrl: true, thumbUrl: true, caption: true, album: true, takenOn: true } as const;
const videoSelect = { id: true, provider: true, youtubeId: true, fbId: true, fbUrl: true, vertical: true, coverUrl: true, title: true, takenOn: true } as const;

export function listPhotos(sdb: SchoolDb, take?: number) {
  return sdb.galleryPhoto.findMany({ orderBy: newest, take, select: photoSelect });
}
export function listVideos(sdb: SchoolDb, take?: number) {
  return sdb.galleryVideo.findMany({ orderBy: newest, take, select: videoSelect });
}
export type GalleryPhotoRow = Awaited<ReturnType<typeof listPhotos>>[number];
export type GalleryVideoRow = Awaited<ReturnType<typeof listVideos>>[number];

/** The albums in use, for the upload form's suggestions. */
export async function albumNames(sdb: SchoolDb) {
  const rows = await sdb.galleryPhoto.findMany({ where: { album: { not: null } }, distinct: ["album"], orderBy: { album: "asc" }, select: { album: true } });
  return rows.map((r) => r.album!);
}

export async function addPhoto(sdb: SchoolDb, schoolId: number, upload: Buffer, meta: PhotoMeta, actorId: number, now = new Date()): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "tooMany" }> {
  if ((await sdb.galleryPhoto.count()) >= MAX_PHOTOS) return { ok: false, error: "tooMany" };
  const [whole, thumb] = await Promise.all([cleanImage(upload, "gallery"), cleanImage(upload, "thumb")]);
  if (!whole.ok) return whole;
  if (!thumb.ok) return thumb;
  const store = getFileStore();
  const hex = randomBytes(6).toString("hex");
  const imageUrl = `schools/${schoolId}/site-gallery-${hex}.${whole.ext}`; // "site-": public
  const thumbUrl = `schools/${schoolId}/site-thumb-${hex}.${thumb.ext}`;
  await store.put(imageUrl, whole.data);
  await store.put(thumbUrl, thumb.data);
  try {
    await sdb.$transaction(async (tx) => {
      const row = await tx.galleryPhoto.create({ data: { schoolId, imageUrl, thumbUrl, caption: meta.caption, album: meta.album, takenOn: dateOnly(meta.takenOn ?? toDhakaYmd(now)) } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "GalleryPhoto", entityId: row.id, after: { imageUrl, caption: meta.caption, album: meta.album } });
    });
  } catch (e) {
    await store.delete(imageUrl).catch(() => {});
    await store.delete(thumbUrl).catch(() => {});
    throw e;
  }
  return { ok: true, key: imageUrl };
}

export async function updatePhoto(sdb: SchoolDb, schoolId: number, id: number, meta: PhotoMeta, actorId: number) {
  const p = await sdb.galleryPhoto.findFirst({ where: { id }, select: photoSelect });
  if (!p) return;
  const after = { caption: meta.caption, album: meta.album, ...(meta.takenOn ? { takenOn: dateOnly(meta.takenOn) } : {}) };
  await sdb.$transaction(async (tx) => {
    await tx.galleryPhoto.updateMany({ where: { id }, data: after });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "GalleryPhoto", entityId: id, before: { caption: p.caption, album: p.album, takenOn: p.takenOn }, after });
  });
}

export async function removePhoto(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const p = await sdb.galleryPhoto.findFirst({ where: { id }, select: photoSelect });
  if (!p) return;
  await sdb.$transaction(async (tx) => {
    await tx.galleryPhoto.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "GalleryPhoto", entityId: id, before: { imageUrl: p.imageUrl, caption: p.caption, album: p.album } });
  });
  const store = getFileStore();
  await store.delete(p.imageUrl).catch(() => {});
  await store.delete(p.thumbUrl).catch(() => {});
}

export async function addVideo(sdb: SchoolDb, schoolId: number, input: VideoInput, actorId: number, now = new Date()): Promise<{ ok: true; id: number } | { ok: false; error: "tooMany" | "duplicate" }> {
  return sdb.$transaction(async (tx) => {
    if ((await tx.galleryVideo.count()) >= MAX_VIDEOS) return { ok: false as const, error: "tooMany" as const };
    const l = input.link;
    const same = l.provider === "youtube" ? { youtubeId: l.youtubeId } : { fbId: l.fbId };
    if (await tx.galleryVideo.count({ where: same })) return { ok: false as const, error: "duplicate" as const };
    const video = l.provider === "youtube"
      ? { provider: "youtube", youtubeId: l.youtubeId }
      : { provider: "facebook", fbId: l.fbId, fbUrl: l.fbUrl, vertical: isVertical(input) };
    const row = await tx.galleryVideo.create({ data: { schoolId, ...video, title: input.title, takenOn: dateOnly(input.takenOn ?? toDhakaYmd(now)) } });
    await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "GalleryVideo", entityId: row.id, after: { ...video, title: input.title } });
    return { ok: true as const, id: row.id };
  });
}

export async function removeVideo(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const v = await sdb.galleryVideo.findFirst({ where: { id }, select: videoSelect });
  if (!v) return;
  await sdb.$transaction(async (tx) => {
    await tx.galleryVideo.deleteMany({ where: { id } });
    await audit(tx, { schoolId, userId: actorId, action: "DELETE", entity: "GalleryVideo", entityId: id, before: { provider: v.provider, youtubeId: v.youtubeId, fbUrl: v.fbUrl, coverUrl: v.coverUrl, title: v.title } });
  });
  if (v.coverUrl) await getFileStore().delete(v.coverUrl).catch(() => {});
}

/** T26.3: a video's cover picture — whole (a reel's is tall), WebP, public; the old one removed. */
export async function setVideoCover(sdb: SchoolDb, schoolId: number, id: number, upload: Buffer, actorId: number): Promise<{ ok: true; key: string } | { ok: false; error: "tooBig" | "notImage" | "notFound" }> {
  const v = await sdb.galleryVideo.findFirst({ where: { id }, select: videoSelect });
  if (!v) return { ok: false, error: "notFound" };
  const cleaned = await cleanImage(upload, "cover");
  if (!cleaned.ok) return cleaned;
  const store = getFileStore();
  const key = `schools/${schoolId}/site-video-${randomBytes(6).toString("hex")}.${cleaned.ext}`; // "site-": public
  await store.put(key, cleaned.data);
  await sdb.$transaction(async (tx) => {
    await tx.galleryVideo.updateMany({ where: { id }, data: { coverUrl: key } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "GalleryVideo", entityId: id, before: { title: v.title, coverUrl: v.coverUrl }, after: { title: v.title, coverUrl: key } });
  });
  if (v.coverUrl) await store.delete(v.coverUrl).catch(() => {});
  return { ok: true, key };
}

/** The cover taken off: the website shows the plain card again (YouTube: its own thumbnail). */
export async function removeVideoCover(sdb: SchoolDb, schoolId: number, id: number, actorId: number) {
  const v = await sdb.galleryVideo.findFirst({ where: { id }, select: videoSelect });
  if (!v?.coverUrl) return;
  await sdb.$transaction(async (tx) => {
    await tx.galleryVideo.updateMany({ where: { id }, data: { coverUrl: null } });
    await audit(tx, { schoolId, userId: actorId, action: "UPDATE", entity: "GalleryVideo", entityId: id, before: { title: v.title, coverUrl: v.coverUrl }, after: { title: v.title, coverUrl: null } });
  });
  await getFileStore().delete(v.coverUrl).catch(() => {});
}
