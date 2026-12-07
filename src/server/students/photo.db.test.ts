// npm run test:db
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { removeStudentPhoto, setStudentPhoto } from "./photo";

const run = Date.now().toString(36);
let dir: string;
let A: number;
let B: number;
let actor: number;
let studentA: number;
let studentB: number;

const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#4477aa" } }).jpeg().toBuffer();
const files = async (schoolId: number) => (await readdir(path.join(dir, "schools", String(schoolId), "students")).catch(() => [])).sort();
const student = (schoolId: number, code: string) =>
  db.student.create({
    data: { schoolId, studentCode: code, nameBn: "ছবি", nameEn: "Photo", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") },
  }).then((s) => s.id);

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "photo-"));
  vi.stubEnv("STORAGE_DIR", dir); // before the first getFileStore() call
  A = (await db.school.create({ data: { code: `pha-${run}`, nameBn: "ক", nameEn: "A", levels: ["SECONDARY"] } })).id;
  B = (await db.school.create({ data: { code: `phb-${run}`, nameBn: "খ", nameEn: "B", levels: ["SECONDARY"] } })).id;
  actor = (await db.user.create({ data: { schoolId: A, email: `ph-${run}@x.test` } })).id;
  studentA = await student(A, "2026-0001");
  studentB = await student(B, "2026-0001");
});

afterAll(async () => {
  for (const schoolId of [A, B]) {
    await db.auditLog.deleteMany({ where: { schoolId } });
    await db.student.deleteMany({ where: { schoolId } });
    await db.user.deleteMany({ where: { schoolId } });
    await db.school.delete({ where: { id: schoolId } });
  }
  await db.$disconnect();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("student photo", () => {
  it("stores a cleaned photo, then replaces it and removes the old file", async () => {
    const first = await setStudentPhoto(forSchool(A), A, studentA, await jpeg(2000, 1500), actor);
    expect(first.ok && first.key).toMatch(new RegExp(`^schools/${A}/students/${studentA}-[a-f0-9]{12}\\.webp$`));
    if (!first.ok) return;
    expect(await files(A)).toEqual([path.basename(first.key)]);
    // read it ourselves: sharp opening the file by name keeps it open on Windows (and then it can't be removed)
    const stored = await sharp(await readFile(path.join(dir, first.key))).metadata();
    expect([stored.format, stored.width, stored.height]).toEqual(["webp", 300, 400]);

    const second = await setStudentPhoto(forSchool(A), A, studentA, await jpeg(900, 1200), actor);
    if (!second.ok) throw new Error("expected ok");
    expect(second.key).not.toBe(first.key); // new name: the browser can't show the old cached one
    expect(await files(A)).toEqual([path.basename(second.key)]);
    expect((await db.student.findUniqueOrThrow({ where: { id: studentA } })).photoUrl).toBe(second.key);

    const logs = await db.auditLog.findMany({ where: { schoolId: A, entity: "Student" }, orderBy: { id: "asc" } });
    expect(logs.map((l) => [l.before, l.after])).toEqual([
      [{ photoUrl: null }, { photoUrl: first.key }],
      [{ photoUrl: first.key }, { photoUrl: second.key }],
    ]);
  });

  it("refuses a fake image and keeps the current photo", async () => {
    const before = (await db.student.findUniqueOrThrow({ where: { id: studentA } })).photoUrl;
    expect(await setStudentPhoto(forSchool(A), A, studentA, Buffer.from("<svg onload=alert(1)>"), actor)).toEqual({ ok: false, error: "notImage" });
    expect((await db.student.findUniqueOrThrow({ where: { id: studentA } })).photoUrl).toBe(before);
    expect(await files(A)).toHaveLength(1);
  });

  it("another school's student is not found, and nothing is written", async () => {
    expect(await setStudentPhoto(forSchool(A), A, studentB, await jpeg(300, 400), actor)).toEqual({ ok: false, error: "notFound" });
    expect(await removeStudentPhoto(forSchool(A), A, studentB, actor)).toBe(false);
    expect(await files(B)).toEqual([]);
    expect((await db.student.findUniqueOrThrow({ where: { id: studentB } })).photoUrl).toBeNull();
  });

  it("removes the photo and its file", async () => {
    expect(await removeStudentPhoto(forSchool(A), A, studentA, actor)).toBe(true);
    expect((await db.student.findUniqueOrThrow({ where: { id: studentA } })).photoUrl).toBeNull();
    expect(await files(A)).toEqual([]);
    expect(await removeStudentPhoto(forSchool(A), A, studentA, actor)).toBe(false); // nothing left to remove
  });
});
