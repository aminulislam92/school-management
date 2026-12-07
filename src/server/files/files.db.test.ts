// npm run test:db — the file register (T18.1): the storage writes it on every put and delete (an
// uploader can't forget it); the backfill adds what was stored before (used files, and leftovers in
// the local folder), counting missing files; where each file is used; the school's summary.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { setStudentPhoto } from "@/server/students/photo";
import { backfillRegister } from "./backfill";
import { noteUploader } from "./register";
import { fileSummary, fileUsage } from "./usage";

const run = Date.now().toString(36);
let S: number;
let dir: string;
const id: Record<string, number> = {};
const sdb = () => forSchool(S);
const jpeg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#4477aa" } }).jpeg().toBuffer();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "files-"));
  vi.stubEnv("STORAGE_DRIVER", "local"); // before the first getFileStore() call
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `fl-${run}`, nameBn: "ফাইল স্কুল", nameEn: "File School", levels: [] } })).id;
  id.actor = (await db.user.create({ data: { schoolId: S, email: `fl-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
  for (const n of [1, 2]) {
    id[`s${n}`] = (await db.student.create({ data: { schoolId: S, studentCode: `fl-${run}-${n}`, nameBn: `ছাত্র ${n}`, nameEn: `S${n}`, dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } })).id;
  }
  id.staff = (await db.staff.create({ data: { schoolId: S, nameEn: "T", designation: "Teacher", phone: "01711999101" } })).id;
}, 60_000);

afterAll(async () => {
  await db.storedFile.deleteMany({ where: { schoolId: S } });
  await db.auditLog.deleteMany({ where: { schoolId: S } });
  await db.staff.deleteMany({ where: { schoolId: S } });
  await db.student.deleteMany({ where: { schoolId: S } });
  await db.userRole.deleteMany({ where: { user: { schoolId: S } } });
  await db.user.deleteMany({ where: { schoolId: S } });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the file register (T18.1)", () => {
  it("an upload is registered with its kind, size and type; replacing it drops the old row; the uploader noted", async () => {
    const first = await setStudentPhoto(sdb(), S, id.s1, await jpeg(900, 1200), id.actor);
    if (!first.ok) throw new Error("photo");
    const row = await db.storedFile.findUniqueOrThrow({ where: { key: first.key } });
    expect([row.schoolId, row.kind, row.contentType, row.bytes > 0, row.uploadedById]).toEqual([S, "studentPhoto", "image/webp", true, null]);
    await noteUploader([first.key], id.actor);
    expect((await db.storedFile.findUniqueOrThrow({ where: { key: first.key } })).uploadedById).toBe(id.actor);
    const second = await setStudentPhoto(sdb(), S, id.s1, await jpeg(600, 800), id.actor);
    if (!second.ok) throw new Error("photo");
    expect(await db.storedFile.findMany({ where: { schoolId: S }, select: { key: true } })).toEqual([{ key: second.key }]);
  });

  it("the backfill: a used file stored before, a leftover in the folder; a missing one counted; once only", async () => {
    // stored before the register: written straight to the folder
    const before = `schools/${S}/students/${id.s2}-aa11.webp`;
    const leftover = `schools/${S}/site-slide-bb22.webp`;
    await mkdir(path.join(dir, "schools", String(S), "students"), { recursive: true });
    await writeFile(path.join(dir, before), Buffer.alloc(1234));
    await writeFile(path.join(dir, leftover), Buffer.alloc(500));
    await db.student.update({ where: { id: id.s2 }, data: { photoUrl: before } });
    await db.staff.update({ where: { id: id.staff }, data: { photoUrl: `schools/${S}/staff/${id.staff}-gone.webp` } }); // no such file
    expect(await backfillRegister({ schoolId: S })).toEqual({ schools: 1, added: 1, missing: 1, leftovers: 1, listed: true });
    expect(await backfillRegister({ schoolId: S })).toMatchObject({ added: 0, leftovers: 0 });
    const kinds = await db.storedFile.findMany({ where: { schoolId: S }, orderBy: { key: "asc" }, select: { key: true, kind: true, bytes: true } });
    expect(kinds.filter((k) => k.key === before || k.key === leftover)).toEqual([
      { key: leftover, kind: "siteSlide", bytes: 500 },
      { key: before, kind: "studentPhoto", bytes: 1234 },
    ]);
  });

  it("where each file is used, and the school's summary with the unused", async () => {
    const files = await db.storedFile.findMany({ where: { schoolId: S }, select: { key: true } });
    const usage = await fileUsage(sdb(), files.map((f) => f.key));
    const photo = await db.student.findUniqueOrThrow({ where: { id: id.s2 }, select: { photoUrl: true } });
    expect(usage.get(photo.photoUrl!)).toEqual([{ model: "student", field: "photoUrl", place: "studentPhoto", id: id.s2 }]);
    expect(usage.has(`schools/${S}/site-slide-bb22.webp`)).toBe(false);
    const sum = await fileSummary(sdb());
    expect([sum.count, sum.unused]).toEqual([3, { count: 1, bytes: 500 }]);
    expect(sum.byKind.map((k) => [k.kind, k.count])).toEqual(expect.arrayContaining([["studentPhoto", 2], ["siteSlide", 1]]));
  });
});
