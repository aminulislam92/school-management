// npm run test:db — the trash (T18.4): a file in use lets go of its places and waits 30 days; a
// restore puts it back where the place is still empty, otherwise as an unused file; rows that are
// only the file (a gallery photo with its thumbnail, a staff document) are made again; the nightly
// purge deletes for good what is 30 days old; every step in the audit log.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { purgeFile, purgeMany, restoreFile, restoreMany, runFilePurge, trashFile, trashMany } from "./trash";

const run = Date.now().toString(36);
const DAY = 86_400_000;
let S: number;
let dir: string;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const k = (name: string) => `schools/${S}/${name}`;
const put = (key: string) => getFileStore().put(key, Buffer.from(`file ${key}`));
const reg = (key: string) => db.storedFile.findUnique({ where: { key }, select: { deletedAt: true, deletedById: true } });
const audits = (action: string) => db.auditLog.count({ where: { schoolId: S, entity: "StoredFile", action } });

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "trash-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `tr-${run}`, nameBn: "ট্র্যাশ", nameEn: "Trash", levels: [] } })).id;
  id.actor = (await db.user.create({ data: { schoolId: S, email: `tr-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  id.student = (await db.student.create({ data: { schoolId: S, studentCode: `TR${run}`, nameBn: "ছাত্র", nameEn: "S", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } })).id;
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "T", designation: "Teacher", phone: "01711999401" } })).id;
}, 60_000);

afterAll(async () => {
  await db.storedFile.deleteMany({ where: { schoolId: S } });
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  await db.galleryPhoto.deleteMany({ where: { schoolId: S } });
  await db.staffDocument.deleteMany({ where: { schoolId: S } });
  await db.staff.deleteMany({ where: { schoolId: S } });
  await db.student.deleteMany({ where: { schoolId: S } });
  await db.userRole.deleteMany({ where: { user: { schoolId: S } } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the trash (T18.4)", () => {
  it("a student's photo: deleted → the profile has none, the file waits; restored → back in place", async () => {
    const key = k(`students/${id.student}-a${run}.webp`);
    await put(key);
    await db.student.update({ where: { id: id.student }, data: { photoUrl: key } });

    expect(await trashFile(sdb(), S, key, id.actor)).toEqual({ ok: true });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl).toBeNull();
    expect(await reg(key)).toMatchObject({ deletedById: id.actor });
    expect((await reg(key))?.deletedAt).not.toBeNull();
    expect(await getFileStore().get(key)).not.toBeNull(); // still stored
    expect(await trashFile(sdb(), S, key, id.actor)).toEqual({ ok: false, error: "notFound" }); // twice: nothing

    expect(await restoreFile(sdb(), S, key, id.actor)).toEqual({ ok: true, placed: 1, places: 1 });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl).toBe(key);
    expect(await reg(key)).toEqual({ deletedAt: null, deletedById: null });
    expect([await audits("DELETE"), await audits("RESTORE")]).toEqual([1, 1]);
  });

  it("a new photo uploaded meanwhile wins: the old one comes back unused", async () => {
    const key = k(`students/${id.student}-a${run}.webp`);
    await trashFile(sdb(), S, key, id.actor);
    const fresh = k(`students/${id.student}-b${run}.webp`);
    await put(fresh);
    await db.student.update({ where: { id: id.student }, data: { photoUrl: fresh } });
    expect(await restoreFile(sdb(), S, key, id.actor)).toEqual({ ok: true, placed: 0, places: 1 });
    expect((await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl).toBe(fresh);
    expect((await reg(key))?.deletedAt).toBeNull(); // out of the trash, unused
  });

  it("a gallery photo: the thumbnail's delete takes the row and both files; a restore makes the row again", async () => {
    const image = k(`site-gallery-${run}aa.webp`);
    const thumb = k(`site-thumb-${run}aa.webp`);
    await put(image);
    await put(thumb);
    const photo = await db.galleryPhoto.create({ data: { schoolId: S, imageUrl: image, thumbUrl: thumb, caption: "খেলা", takenOn: new Date("2026-03-01") } });

    await trashFile(sdb(), S, thumb, id.actor);
    expect(await db.galleryPhoto.findUnique({ where: { id: photo.id } })).toBeNull();
    expect([(await reg(image))?.deletedAt, (await reg(thumb))?.deletedAt].every(Boolean)).toBe(true);

    expect(await restoreFile(sdb(), S, image, id.actor)).toEqual({ ok: true, placed: 1, places: 1 });
    const back = await db.galleryPhoto.findUniqueOrThrow({ where: { id: photo.id } });
    expect([back.imageUrl, back.thumbUrl, back.caption, back.takenOn.toISOString().slice(0, 10)]).toEqual([image, thumb, "খেলা", "2026-03-01"]);
    expect([(await reg(image))?.deletedAt, (await reg(thumb))?.deletedAt]).toEqual([null, null]);
  });

  it("a staff document: the row goes and comes back", async () => {
    const key = k(`staff/docs/${id.staff}-${run}.pdf`);
    await put(key);
    const doc = await db.staffDocument.create({ data: { schoolId: S, staffId: id.staff, kind: "OTHER", title: "সনদ", fileKey: key } });
    await trashFile(sdb(), S, key, id.actor);
    expect(await db.staffDocument.count({ where: { staffId: id.staff } })).toBe(0);
    expect((await restoreFile(sdb(), S, key, id.actor)).ok).toBe(true);
    expect((await db.staffDocument.findUniqueOrThrow({ where: { id: doc.id } })).title).toBe("সনদ");
  });

  it("delete for good now: the stored file and its row go, in the audit log", async () => {
    const key = k(`students/${id.student}-b${run}.webp`);
    await trashFile(sdb(), S, key, id.actor);
    expect(await purgeFile(sdb(), S, key, id.actor)).toEqual({ ok: true });
    expect(await getFileStore().get(key)).toBeNull();
    expect(await reg(key)).toBeNull();
    expect(await audits("PURGE")).toBe(1);
  });

  it("the nightly purge: only 30 days old; a file used again leaves the trash instead", async () => {
    const now = new Date();
    const old = k(`students/old-${run}.webp`);
    const young = k(`students/young-${run}.webp`);
    const usedAgain = k(`students/again-${run}.webp`);
    for (const key of [old, young, usedAgain]) await put(key);
    await db.storedFile.updateMany({ where: { key: { in: [old, usedAgain] } }, data: { deletedAt: new Date(now.getTime() - 31 * DAY) } });
    await db.storedFile.updateMany({ where: { key: young }, data: { deletedAt: new Date(now.getTime() - 29 * DAY) } });
    await db.student.update({ where: { id: id.student }, data: { photoUrl: usedAgain } });

    const report = await runFilePurge(now, [S]);
    expect(report.schools).toEqual([{ schoolId: S, purged: 1, bytes: expect.any(Number) }]);
    expect(await reg(old)).toBeNull();
    expect(await getFileStore().get(old)).toBeNull();
    expect((await reg(young))?.deletedAt).not.toBeNull();
    expect((await reg(usedAgain))?.deletedAt).toBeNull();
  });

  it("many at once: a gallery pair counted once; back — one in place, one unused; then gone for good", async () => {
    const a = k(`students/many-a-${run}.webp`);
    const b = k(`students/many-b-${run}.webp`);
    const image = k(`site-gallery-${run}bb.webp`);
    const thumb = k(`site-thumb-${run}bb.webp`);
    for (const key of [a, b, image, thumb]) await put(key);
    await db.student.update({ where: { id: id.student }, data: { photoUrl: a } });
    await db.galleryPhoto.create({ data: { schoolId: S, imageUrl: image, thumbUrl: thumb, takenOn: new Date("2026-03-02") } });

    expect(await trashMany(sdb(), S, [a, b, image, thumb], id.actor)).toBe(3); // the thumbnail went with its picture
    expect((await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl).toBeNull();

    expect(await restoreMany(sdb(), S, [a, b, image, thumb], id.actor)).toEqual({ n: 3, unused: 1 }); // b was unused
    expect((await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl).toBe(a);

    await trashMany(sdb(), S, [b, image], id.actor);
    expect(await purgeMany(sdb(), S, [b, image, thumb], id.actor)).toBe(2); // the pair counted once
    expect(await Promise.all([b, image, thumb].map(reg))).toEqual([null, null, null]);
  });
});

