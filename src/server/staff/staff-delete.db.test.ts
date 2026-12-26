// npm run test:db — T2.20: a staff member added by mistake can be deleted (their login if never used,
// their files to the trash); anyone with work on record cannot — they are marked "left" instead.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { getFileStore } from "@/server/storage";
import { StaffInput } from "./staff-schema";
import { createStaff, createStaffLogin } from "./staff";
import { deleteStaff, staffRecords } from "./staff-delete";

const run = Date.now().toString(36);
let S: number;
let other: number;
let admin: number;
let dir: string;
const sdb = () => forSchool(S);
let n = 0;
const add = async (nameEn: string, school = S) => {
  const phone = `017${String((Date.now() + n++ * 7919) % 1e8).padStart(8, "0")}`;
  const r = await createStaff(forSchool(school), school, StaffInput.parse({ nameBn: "", nameEn, designation: "সহকারী শিক্ষক", phone, email: "", joiningDate: "", qualification: "", indexNo: "" }), admin);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.staffId;
};

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "staff-del-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  S = (await db.school.create({ data: { code: `sd-${run}`, nameBn: "স", nameEn: "S", levels: [] } })).id;
  other = (await db.school.create({ data: { code: `sd2-${run}`, nameBn: "অ", nameEn: "O", levels: [] } })).id;
  admin = (await db.user.create({ data: { schoolId: S, email: `sd-${run}@x.test`, roles: { create: [{ role: "ADMIN" }] } } })).id;
}, 60_000);

afterAll(async () => {
  for (const s of [S, other]) {
    await db.staffAttendance.deleteMany({ where: { schoolId: s } });
    await db.staff.deleteMany({ where: { schoolId: s } });
    await db.storedFile.deleteMany({ where: { schoolId: s } });
    await db.auditLog.deleteMany({ where: { schoolId: s } });
    await db.userRole.deleteMany({ where: { user: { schoolId: s } } });
    await db.user.deleteMany({ where: { schoolId: s } });
  }
  await db.school.deleteMany({ where: { id: { in: [S, other] } } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

describe("deleting a staff member added by mistake (T2.20)", () => {
  it("no work on record: gone, with their unused login; the photo to the trash; audited", async () => {
    const id = await add("Twice Added");
    const login = await createStaffLogin(sdb(), S, id, ["TEACHER"], admin);
    if (!login.ok) throw new Error("login");
    const photo = `schools/${S}/staff/${id}-ab${run}.webp`;
    await getFileStore().put(photo, Buffer.from("x"));
    await db.staff.update({ where: { id }, data: { photoUrl: photo } });
    const userId = (await db.staff.findUniqueOrThrow({ where: { id } })).userId!;

    expect(await staffRecords(sdb(), id)).toEqual({});
    expect(await deleteStaff(sdb(), S, id, admin)).toEqual({ ok: true, name: "Twice Added" });
    expect(await db.staff.findUnique({ where: { id } })).toBeNull();
    expect(await db.user.findUnique({ where: { id: userId } })).toBeNull();
    expect((await db.storedFile.findUnique({ where: { key: photo } }))?.deletedAt).toBeTruthy();
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "Staff", action: "DELETE", entityId: String(id) } })).toBe(1);
  });

  it("work on record (attendance, a used login) keeps them; another school's, or oneself, never", async () => {
    const worked = await add("Has Attendance");
    await db.staffAttendance.create({ data: { schoolId: S, staffId: worked, date: new Date("2026-12-01"), status: "PRESENT" } });
    expect(await deleteStaff(sdb(), S, worked, admin)).toEqual({ ok: false, error: "hasRecords", records: { attendance: 1 } });

    const signedIn = await add("Signed In");
    const l = await createStaffLogin(sdb(), S, signedIn, ["TEACHER"], admin);
    if (!l.ok) throw new Error("login");
    await db.user.updateMany({ where: { staff: { id: signedIn } }, data: { lastLoginAt: new Date() } });
    expect(await deleteStaff(sdb(), S, signedIn, admin)).toMatchObject({ ok: false, records: { loginUsed: 1 } });

    const theirs = await add("Other School", other);
    expect(await deleteStaff(sdb(), S, theirs, admin)).toEqual({ ok: false, error: "notFound" });

    const me = await add("Me");
    await db.staff.update({ where: { id: me }, data: { userId: admin } });
    expect(await deleteStaff(sdb(), S, me, admin)).toEqual({ ok: false, error: "self" });
    expect(await db.staff.count({ where: { id: { in: [worked, signedIn, theirs, me] } } })).toBe(4);
  });
});
