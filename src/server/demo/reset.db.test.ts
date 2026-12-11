// npm run test:db — a demo school's reset (T22.5). The demo school goes back to its structure
// (sessions, classes, sections, staff, the admins stay; students, enrollments, notices, finance,
// logins of others, their audit lines and unused files go). The normal school next to it keeps
// every single row: each of its tables is counted before and after. A normal school is refused.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { CHILD_MODELS, SCHOOL_MODELS, scopeWhere, type ModelName } from "@/server/db/tenant-scope";
import { getFileStore } from "@/server/storage";
import { relations, RESET_KEEP } from "./reset-plan";
import { resetDemoSchool, wipeDemoSchool } from "./reset";

const run = Date.now().toString(36);
let D: number;
let N: number;
let dir: string;
const ALL = [...SCHOOL_MODELS, ...(Object.keys(CHILD_MODELS) as ModelName[])];
type Counter = { count(a: object): Promise<number>; deleteMany(a: object): Promise<unknown> };
const of = (m: ModelName) => (db as unknown as Record<string, Counter>)[m[0].toLowerCase() + m.slice(1)];
const countAll = async (schoolId: number) => Object.fromEntries(await Promise.all(ALL.map(async (m) => [m, await of(m).count({ where: scopeWhere(m, schoolId) })])));

/** One school with a bit of everything: structure (kept) and activity (wiped). */
async function fill(schoolId: number, tag: string) {
  const session = await db.academicSession.create({ data: { schoolId, name: "2026", startDate: new Date("2026-01-01"), endDate: new Date("2026-12-31"), isCurrent: true } });
  const cls = await db.schoolClass.create({ data: { schoolId, nameBn: "ষষ্ঠ", nameEn: "Six", level: "SECONDARY", order: 9 } });
  const section = await db.section.create({ data: { schoolId, classId: cls.id, name: "A" } });
  const admin = await db.user.create({ data: { schoolId, email: `${tag}-admin@x.test`, roles: { create: [{ role: "ADMIN" }] } } });
  const teacherUser = await db.user.create({ data: { schoolId, username: `teacher`, roles: { create: [{ role: "TEACHER" }] } } });
  await db.staff.create({ data: { schoolId, userId: teacherUser.id, nameEn: "Teacher", designation: "Teacher", phone: "01711000777" } });
  const st = await db.student.create({ data: { schoolId, studentCode: `${tag}-1`, nameBn: "ছাত্র", nameEn: "Student", dateOfBirth: new Date("2014-01-01"), gender: "MALE", religion: "ISLAM", admissionDate: new Date("2026-01-01"), photoUrl: `schools/${schoolId}/students/${tag}.webp` } });
  const g = await db.guardian.create({ data: { schoolId, name: "অভিভাবক", phone: "01711000778" } });
  await db.studentGuardian.create({ data: { studentId: st.id, guardianId: g.id, relation: "FATHER", isPrimary: true } });
  await db.enrollment.create({ data: { schoolId, studentId: st.id, sessionId: session.id, classId: cls.id, sectionId: section.id, roll: 1 } });
  await db.notice.create({ data: { schoolId, title: "নোটিশ", body: "…", createdById: admin.id } });
  await db.notification.create({ data: { schoolId, userId: teacherUser.id, kind: "expense.pending" } });
  await db.auditLog.create({ data: { schoolId, userId: admin.id, action: "CREATE", entity: "Student", entityId: String(st.id) } });
  await db.auditLog.create({ data: { schoolId, userId: null, action: "DEMO", entity: "School", entityId: String(schoolId) } });
  // the student's photo: a real file and its register row
  const key = `schools/${schoolId}/students/${tag}.webp`;
  await getFileStore().put(key, Buffer.from("photo"));
  if (!(await db.storedFile.findUnique({ where: { key } }))) await db.storedFile.create({ data: { schoolId, key, kind: "studentPhoto", bytes: 5, contentType: "image/webp" } });
  return { admin, teacherUser };
}

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "demo-reset-"));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_DIR", dir);
  D = (await db.school.create({ data: { code: `rs-${run}`, nameBn: "ডেমো", nameEn: "Demo", levels: [], isDemo: true } })).id;
  N = (await db.school.create({ data: { code: `rn-${run}`, nameBn: "আসল", nameEn: "Real", levels: [] } })).id;
  await fill(D, `d${run}`);
  await fill(N, `n${run}`);
}, 60_000);

afterAll(async () => {
  // clean up both through the wipe itself, then the kept tables (in passes, children first)
  await db.school.updateMany({ where: { id: { in: [D, N] } }, data: { isDemo: true } });
  for (const s of [D, N]) await wipeDemoSchool(s);
  // the kept tables, each before the tables it points at (as the wipe orders its own)
  const kept = new Set<ModelName>([...RESET_KEEP, "AuditLog", "StoredFile", "User"]);
  const rels = relations().filter((r) => r.from !== r.to && kept.has(r.from) && kept.has(r.to));
  const left = new Set(kept);
  while (left.size) {
    const next = [...left].filter((m) => !rels.some((r) => r.to === m && left.has(r.from)));
    if (!next.length) throw new Error(`cleanup: ${[...left].join(", ")}`);
    for (const m of next) {
      for (const s of [D, N]) await of(m).deleteMany({ where: scopeWhere(m, s) });
      left.delete(m);
    }
  }
  await db.school.deleteMany({ where: { id: { in: [D, N] } } });
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
}, 60_000);

describe("a demo school's reset (T22.5)", () => {
  it("a normal school: refused, nothing changed", async () => {
    const before = await countAll(N);
    await expect(wipeDemoSchool(N)).rejects.toThrow(/demo school/);
    await expect(resetDemoSchool(N, [])).rejects.toThrow(/demo school/);
    expect(await countAll(N)).toEqual(before);
  });

  it("the demo school back to its structure; the normal school keeps every row", async () => {
    const normal = await countAll(N);
    const r = await resetDemoSchool(D, []); // no refill: only what the wipe does
    expect(r.rows).toBeGreaterThan(0);
    expect(r.files).toBe(1);
    expect(r.steps).toEqual([]);

    // the normal school: every table, exactly as before; its photo still there
    expect(await countAll(N)).toEqual(normal);
    expect(await getFileStore().get(`schools/${N}/students/n${run}.webp`)).not.toBeNull();

    // the demo school: activity gone, structure and admins kept
    const d = await countAll(D);
    for (const m of ["Student", "Guardian", "StudentGuardian", "Enrollment", "Notice", "Notification", "StoredFile"] as const) expect(d[m], m).toBe(0);
    for (const m of ["AcademicSession", "SchoolClass", "Section", "Staff"] as const) expect(d[m], m).toBe(1);
    const users = await db.user.findMany({ where: { schoolId: D }, include: { roles: true } });
    expect(users.map((u) => u.roles.map((x) => x.role))).toEqual([["ADMIN"]]);
    expect(users[0].sessionVersion).toBeGreaterThan(0); // logged out
    expect((await db.staff.findFirstOrThrow({ where: { schoolId: D } })).userId).toBeNull();
    expect((await db.auditLog.findMany({ where: { schoolId: D } })).map((a) => a.entity)).toEqual(["School"]);
    expect(await getFileStore().get(`schools/${D}/students/d${run}.webp`)).toBeNull();
  });
});
