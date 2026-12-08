// npm run test:db — the files demo (T18.6) through the real rules: photos (WebP, registered),
// two unused leftovers, one photo in the trash; once only; the file manager sees it all.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { parseFileQuery } from "@/server/files/file-access";
import { listFiles } from "@/server/files/manager";
import { fillFilesDemo } from "./files-demo";

const run = Date.now().toString(36);
let S: number;
let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "files-demo-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `fd-${run}`, nameBn: "ফাইল ডেমো", nameEn: "Files Demo", levels: [] } })).id;
  await db.user.create({ data: { schoolId: S, email: `fd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
  for (let n = 1; n <= 3; n++) {
    await db.student.create({ data: { schoolId: S, studentCode: `fd-${run}-${n}`, nameBn: `শিশু ${n}`, nameEn: `C${n}`, dateOfBirth: new Date("2017-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01") } });
  }
  await db.staff.create({ data: { schoolId: S, nameEn: "T", designation: "Teacher", phone: "01711999501" } });
}, 60_000);

afterAll(async () => {
  const where = { schoolId: S };
  await db.storedFile.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.student.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("the files demo (T18.6)", () => {
  it("photos, leftovers and one in the trash; again adds nothing", async () => {
    expect(await fillFilesDemo(S)).toEqual({ studentPhotos: 3, staffPhotos: 1, unused: 2, trashed: 1 });
    const files = await db.storedFile.findMany({ where: { schoolId: S }, select: { kind: true, contentType: true, bytes: true, deletedAt: true } });
    expect(files).toHaveLength(6);
    expect(files.every((f) => f.contentType === "image/webp" && f.bytes > 0)).toBe(true);
    expect(files.filter((f) => f.kind === "studentPhoto" && f.deletedAt === null && f.bytes <= 200 * 1024)).toHaveLength(4); // 2 in use + 2 leftovers
    expect(files.filter((f) => f.deletedAt !== null)).toHaveLength(1);
    expect(await db.student.count({ where: { schoolId: S, photoUrl: { not: null } } })).toBe(2);

    expect(await fillFilesDemo(S)).toEqual({ studentPhotos: 0, staffPhotos: 0, unused: 0, trashed: 0 });
  }, 60_000);

  it("the file manager: two unused, the rest used", async () => {
    const all = ["studentPhoto", "staffPhoto"] as const;
    expect((await listFiles(forSchool(S), S, all, parseFileQuery({ status: "unused" }), true)).total).toBe(2);
    expect((await listFiles(forSchool(S), S, all, parseFileQuery({ status: "used" }), true)).total).toBe(3);
  }, 30_000);
});
