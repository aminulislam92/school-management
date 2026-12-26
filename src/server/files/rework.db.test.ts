// npm run test:db — reusing, replacing and shrinking pictures, and clearing out unused files
// (T18.7–T18.10): a pick copies only a website picture of this school; a replace puts the new picture
// in every place (a gallery photo with a new thumbnail) and sends the old one to the trash; a shrink
// keeps a file only when it got smaller; the old files can be restored; every change audited.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { shrinkPlan } from "./image-rules";
import { libraryPage, pickSource, replaceFile, shrinkFiles, shrinkPreview, staffPhotos, staffPhotoSource, trashUnused, unusedFiles } from "./rework";
import { restoreFile } from "./trash";

const run = Date.now().toString(36);
let S: number;
let other: number;
let dir: string;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const k = (name: string, school = S) => `schools/${school}/${name}`;
/** A real picture (a noisy one, so it is big and shrinks), registered like an upload. */
const picture = (w: number, h: number) =>
  sharp(Buffer.from(Array.from({ length: w * h * 3 }, (_, i) => (i * 7919) % 251)), { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
const put = async (key: string, w = 1600, h = 900) => getFileStore().put(key, await picture(w, h));
const reg = (key: string) => db.storedFile.findUnique({ where: { key }, select: { deletedAt: true, bytes: true } });
const audits = (action: string) => db.auditLog.count({ where: { schoolId: S, entity: "StoredFile", action } });

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "rework-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `rw-${run}`, nameBn: "ফাইল", nameEn: "Files", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `rw2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  id.actor = (await db.user.create({ data: { schoolId: S, email: `rw-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  id.student = (await db.student.create({ data: { schoolId: S, studentCode: `RW${run}`, nameBn: "ছাত্র", nameEn: "S", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } })).id;
}, 60_000);

afterAll(async () => {
  for (const s of [S, other]) {
    await db.storedFile.deleteMany({ where: { schoolId: s } });
    await db.auditLog.deleteMany({ where: { schoolId: s } });
    await db.galleryPhoto.deleteMany({ where: { schoolId: s } });
    await db.siteSlide.deleteMany({ where: { schoolId: s } });
  }
  await db.student.deleteMany({ where: { schoolId: S } });
  await db.staff.deleteMany({ where: { schoolId: { in: [S, other] } } });
  await db.userRole.deleteMany({ where: { user: { schoolId: S } } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.deleteMany({ where: { id: { in: [S, other] } } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("pick an earlier picture (T18.7)", () => {
  it("only a website picture of this school, not in the trash; warns when too small", async () => {
    const slide = k(`site-slide-aa${run}.webp`);
    const small = k(`site-facility-bb${run}.webp`);
    const photo = k(`students/${id.student}-cc${run}.webp`);
    await put(slide);
    await put(small, 400, 300);
    await put(photo, 300, 400);
    await put(k(`site-slide-dd${run}.webp`, other));

    const ok = await pickSource(sdb(), S, slide, "siteFacility");
    expect(ok.ok && ok.small).toBe(false);
    const tiny = await pickSource(sdb(), S, small, "siteSlide");
    expect(tiny.ok && tiny.small).toBe(true);
    expect(await pickSource(sdb(), S, photo, "siteSlide")).toEqual({ ok: false, error: "notAllowed" }); // private
    expect(await pickSource(sdb(), S, k(`site-slide-dd${run}.webp`, other), "siteSlide")).toEqual({ ok: false, error: "notFound" }); // another school's
    expect(await pickSource(sdb(), S, slide, "studentPhoto")).toEqual({ ok: false, error: "notAllowed" }); // not a picking place

    const lib = await libraryPage(sdb(), "siteSlide", "", 1);
    expect(lib.files.map((f) => f.key).sort()).toEqual([slide, small].sort()); // no student photo, no other school
  });
});

describe("replace a picture (T18.8)", () => {
  it("every place gets the new picture under a new name; the old one waits in the trash", async () => {
    const key = k(`site-slide-ee${run}.webp`);
    await put(key);
    const slide = await db.siteSlide.create({ data: { schoolId: S, imageUrl: key, sortOrder: 9 } });
    const r = await replaceFile(sdb(), S, key, await picture(2400, 1200), id.actor);
    expect(r.ok && r.places).toBe(1);
    const now = (await db.siteSlide.findUniqueOrThrow({ where: { id: slide.id } })).imageUrl;
    expect(now).not.toBe(key);
    expect(now.startsWith(k("site-slide-"))).toBe(true);
    expect((await reg(key))?.deletedAt).not.toBeNull(); // old in the trash
    expect((await sharp((await getFileStore().get(now))!).metadata()).width).toBe(2000); // cut to a slide's size
    expect(await audits("REPLACE")).toBe(1);
    // restored, the old picture comes back as an unused file; the slide keeps the new one
    expect((await restoreFile(sdb(), S, key, id.actor)).ok).toBe(true);
    expect((await db.siteSlide.findUniqueOrThrow({ where: { id: slide.id } })).imageUrl).toBe(now);
  });

  it("a gallery photo gets a new thumbnail with it; a PDF or a thumbnail alone is not replaced", async () => {
    const whole = k(`site-gallery-ff${run}.webp`);
    const thumb = k(`site-thumb-ff${run}.webp`);
    await put(whole);
    await put(thumb, 600, 450);
    const g = await db.galleryPhoto.create({ data: { schoolId: S, album: "A", imageUrl: whole, thumbUrl: thumb, takenOn: new Date("2026-12-01") } });
    expect((await replaceFile(sdb(), S, whole, await picture(1800, 1200), id.actor)).ok).toBe(true);
    const row = await db.galleryPhoto.findUniqueOrThrow({ where: { id: g.id } });
    expect([row.imageUrl === whole, row.thumbUrl === thumb]).toEqual([false, false]);
    expect((await reg(thumb))?.deletedAt).not.toBeNull();
    expect(await replaceFile(sdb(), S, row.thumbUrl, await picture(600, 450), id.actor)).toEqual({ ok: false, error: "notReplaceable" });
    expect(await replaceFile(sdb(), S, row.imageUrl, Buffer.from("not a picture"), id.actor)).toEqual({ ok: false, error: "notImage" });
  });
});

describe("shrink (T18.9)", () => {
  it("measures first; keeps only what got smaller; the student's photo points to the new file", async () => {
    const key = k(`students/${id.student}-gg${run}.webp`);
    await put(key, 2400, 1800); // an old upload, much bigger than needed
    await db.student.update({ where: { id: id.student }, data: { photoUrl: key } });
    const plan = shrinkPlan("light")!;
    const p = await shrinkPreview(sdb(), key, plan, true);
    expect(p.ok && p.worth && p.after < p.before && p.picture?.startsWith("data:image/webp;base64,")).toBe(true);
    expect((await reg(key))?.deletedAt).toBeNull(); // nothing saved by a preview

    const r = await shrinkFiles(sdb(), S, [key], plan, id.actor);
    expect([r.done, r.skipped, r.saved > 0]).toEqual([1, 0, true]);
    const now = (await db.student.findUniqueOrThrow({ where: { id: id.student } })).photoUrl!;
    expect(now).not.toBe(key);
    expect((await reg(now))!.bytes).toBeLessThan((await reg(key))!.bytes);
    // again: already small, nothing changes
    expect((await shrinkFiles(sdb(), S, [now], plan, id.actor)).skipped).toBe(1);
    expect(await audits("SHRINK")).toBe(1);
  });

  it("a KB limit holds even when the lowest quality isn't enough: the picture gets smaller too", async () => {
    const key = k(`site-slide-kb${run}.webp`);
    await put(key, 2000, 800);
    const plan = shrinkPlan("custom", { maxSide: null, maxKb: 30 })!;
    const p = await shrinkPreview(sdb(), key, plan, true);
    expect(p.ok && p.after <= 30 * 1024).toBe(true);
    if (p.ok && p.picture) {
      const { width = 0 } = await sharp(Buffer.from(p.picture.split(",")[1], "base64")).metadata();
      expect(width).toBeGreaterThanOrEqual(400);
    }
  });
});

describe("unused files (T18.10)", () => {
  it("counts and trashes the unused ones; 'older than 30 days' spares a fresh upload", async () => {
    const fresh = k(`site-popup-hh${run}.webp`);
    const old = k(`site-popup-ii${run}.webp`);
    await put(fresh, 300, 300);
    await put(old, 300, 300);
    await db.storedFile.update({ where: { key: old }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    const kinds = ["sitePopup"] as const;
    expect((await unusedFiles(sdb(), kinds, null)).count).toBe(2);
    expect((await unusedFiles(sdb(), kinds, 30)).keys).toEqual([old]);
    const r = await trashUnused(sdb(), S, kinds, 30, id.actor);
    expect(r.n).toBe(1);
    expect((await reg(old))?.deletedAt).not.toBeNull();
    expect((await reg(fresh))?.deletedAt).toBeNull();
  });
});

describe("a teacher's profile photo for the website (T18.11)", () => {
  it("working staff with a photo, head first; only for the head / president / member places; only this school's", async () => {
    const mk = (nameBn: string, designation: string, o: object = {}) =>
      db.staff.create({ data: { schoolId: S, nameEn: nameBn, nameBn, designation, phone: `017${Math.floor(Math.random() * 1e8)}`, ...o } });
    const photoKey = (x: string) => k(`staff/${x}-${run}.webp`);
    await put(photoKey("t"), 300, 400);
    await put(photoKey("h"), 300, 400);
    await put(photoKey("a"), 300, 400);
    const teacher = await mk("ক শিক্ষক", "সহকারী শিক্ষক", { photoUrl: photoKey("t") });
    const head = await mk("খ প্রধান", "প্রধান শিক্ষক", { photoUrl: photoKey("h") });
    const asst = await mk("গ সহকারী প্রধান", "সহকারী প্রধান শিক্ষক", { photoUrl: photoKey("a") });
    await mk("ঘ ছবি নেই", "সহকারী শিক্ষক");
    await mk("ঙ চলে গেছেন", "প্রধান শিক্ষক", { photoUrl: photoKey("t"), isActive: false });
    const theirs = await db.staff.create({ data: { schoolId: other, nameEn: "Other", designation: "প্রধান শিক্ষক", phone: "01700000999", photoUrl: k(`staff/o-${run}.webp`, other) } });

    expect((await staffPhotos(sdb(), "")).map((x) => x.nameBn)).toEqual(["খ প্রধান", "গ সহকারী প্রধান", "ক শিক্ষক"]);
    expect((await staffPhotos(sdb(), "সহকারী")).map((x) => x.id)).toEqual([asst.id, teacher.id]);

    const got = await staffPhotoSource(sdb(), S, head.id, "siteHead");
    expect(got.ok && got.staff).toEqual({ id: head.id, name: "খ প্রধান" });
    expect((await staffPhotoSource(sdb(), S, head.id, "siteSlide")).ok).toBe(false); // not a place for a person's photo
    expect(await staffPhotoSource(sdb(), S, theirs.id, "siteHead")).toEqual({ ok: false, error: "notFound" }); // another school's
    const gone = await db.staff.findFirstOrThrow({ where: { schoolId: S, isActive: false } });
    expect(await staffPhotoSource(sdb(), S, gone.id, "siteMember")).toEqual({ ok: false, error: "notFound" });
  });
});
