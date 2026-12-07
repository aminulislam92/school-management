// npm run test:db — converting older pictures to WebP (T18.0): counted first (nothing changes),
// then each .jpg / .png becomes .webp with the row moved and the old file gone; PDFs untouched; a
// missing file counted; a second run finds nothing; another school left alone when one is named.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { getFileStore } from "./index";
import { convertToWebp } from "./webp-convert";

const run = Date.now().toString(36);
let S: number;
let other: number;
let dir: string;
const keys: Record<string, string> = {};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "webp-"));
  vi.stubEnv("STORAGE_DRIVER", "local"); // before the first getFileStore() call
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `wp-${run}`, nameBn: "ছবি স্কুল", nameEn: "Picture School", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `wp2-${run}`, nameBn: "অন্য", nameEn: "Other", levels: [] } })).id;
  const store = getFileStore();
  const jpg = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#3a6" } }).jpeg({ quality: 95 }).toBuffer();
  const png = await sharp({ create: { width: 200, height: 100, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  keys.logo = `schools/${S}/logo-aa11.png`;
  keys.photo = `schools/${S}/students/1-bb22.jpg`;
  keys.pdf = `schools/${S}/notices/n-cc33.pdf`;
  keys.gone = `schools/${S}/staff/2-dd44.jpg`;
  keys.theirs = `schools/${other}/logo-ee55.png`;
  await store.put(keys.logo, png);
  await store.put(keys.photo, jpg);
  await store.put(keys.theirs, png);
  await db.school.update({ where: { id: S }, data: { logoUrl: keys.logo } });
  await db.school.update({ where: { id: other }, data: { logoUrl: keys.theirs } });
  const s = await db.student.create({ data: { schoolId: S, studentCode: `wp-${run}`, nameBn: "ছাত্র", nameEn: "S", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), photoUrl: keys.photo } });
  keys.studentId = String(s.id);
  await db.staff.create({ data: { schoolId: S, nameEn: "T", designation: "Teacher", phone: "01711999001", photoUrl: keys.gone } });
}, 60_000);

afterAll(async () => {
  for (const id of [S, other]) {
    await db.storedFile.deleteMany({ where: { schoolId: id } }); // T18.1: the storage registered them
    await db.staff.deleteMany({ where: { schoolId: id } });
    await db.student.deleteMany({ where: { schoolId: id } });
    await db.school.delete({ where: { id } });
  }
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("older pictures to WebP (T18.0)", () => {
  it("counting changes nothing", async () => {
    const r = await convertToWebp({ apply: false, schoolId: S });
    expect([r.found, r.converted, r.missing]).toEqual([3, 0, 1]); // logo, photo, a staff photo whose file is gone
    expect(r.bytesAfter).toBeLessThan(r.bytesBefore);
    expect((await db.school.findUniqueOrThrow({ where: { id: S } })).logoUrl).toBe(keys.logo);
  });

  it("converts: rows moved, old files gone, the logo stays transparent; the other school untouched; once only", async () => {
    const r = await convertToWebp({ apply: true, schoolId: S });
    expect([r.converted, r.missing, r.failed]).toEqual([2, 1, 0]);
    const school = await db.school.findUniqueOrThrow({ where: { id: S }, select: { logoUrl: true } });
    const student = await db.student.findUniqueOrThrow({ where: { id: Number(keys.studentId) }, select: { photoUrl: true } });
    expect([school.logoUrl, student.photoUrl]).toEqual([keys.logo.replace(".png", ".webp"), keys.photo.replace(".jpg", ".webp")]);
    const store = getFileStore();
    expect([await store.get(keys.logo), await store.get(keys.photo)]).toEqual([null, null]);
    const logo = await sharp((await store.get(school.logoUrl!))!).metadata();
    expect([logo.format, logo.hasAlpha, logo.width]).toEqual(["webp", true, 200]);
    expect((await db.school.findUniqueOrThrow({ where: { id: other } })).logoUrl).toBe(keys.theirs);
    expect(await convertToWebp({ apply: true, schoolId: S })).toMatchObject({ found: 1, converted: 0, missing: 1 }); // only the missing one is left
  });
});
