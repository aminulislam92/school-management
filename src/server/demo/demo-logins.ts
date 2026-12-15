// The shared logins of a demo school (T22.4), so a visitor can try each part: admin, teacher,
// accountant, guardian, student — all with one known password (DEMO_PASSWORD), shown on the demo
// school's login page. Usernames "admin", "teacher", "accountant", "guardian"; the student logs in
// with their Student ID, as every student does. Made once, then only put right again on later runs
// (password back, switched on, unlocked, no "change it first"). Only for a demo school. Teacher and
// accountant need staff, guardian and student a studying student (run after those demos).
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/server/auth/password";

export const DEMO_PASSWORD = "demo1234";
export const DEMO_ROLES = ["ADMIN", "TEACHER", "ACCOUNTANT", "GUARDIAN", "STUDENT"] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
export type DemoLogin = { role: DemoRole; identifier: string };

/** The logins saved for the login page (only known roles, in order). */
export function readDemoLogins(v: unknown): DemoLogin[] {
  if (!Array.isArray(v)) return [];
  const list = v.filter((x): x is DemoLogin => !!x && typeof x === "object" && DEMO_ROLES.includes((x as DemoLogin).role) && typeof (x as DemoLogin).identifier === "string");
  return DEMO_ROLES.flatMap((r) => list.filter((x) => x.role === r).slice(0, 1));
}

export async function ensureDemoLogins(schoolId: number): Promise<{ logins: DemoLogin[]; missing: DemoRole[] }> {
  const school = await db.school.findUnique({ where: { id: schoolId }, select: { isDemo: true, demoLogins: true } });
  if (!school?.isDemo) throw new Error("Not a demo school: demo logins are made only in a school marked as a demo school.");
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const fresh = { passwordHash, isActive: true, mustChangePassword: false, failedLoginCount: 0, lockedUntil: null };
  const put = async (userId: number, role: Role) => {
    await db.user.update({ where: { id: userId }, data: fresh });
    await db.userRole.upsert({ where: { userId_role: { userId, role } }, create: { userId, role }, update: {} });
  };
  const byName = (username: string) => db.user.findFirst({ where: { schoolId, username }, select: { id: true } });
  const logins: DemoLogin[] = [];
  const missing: DemoRole[] = [];

  // admin: a login of its own (the school's real admin stays private)
  const admin = await byName("admin");
  if (admin) await put(admin.id, "ADMIN");
  else await db.user.create({ data: { schoolId, username: "admin", displayName: "ডেমো অ্যাডমিন", ...fresh, roles: { create: [{ role: "ADMIN" }] } } });
  logins.push({ role: "ADMIN", identifier: "admin" });

  // a staff login: an existing one by its username, else a staff member who has no login yet
  const staffLogin = async (username: "teacher" | "accountant", role: Role, pick: () => Promise<{ id: number } | null>) => {
    const u = await byName(username);
    if (u) return put(u.id, role).then(() => true);
    const s = await pick();
    if (!s) return false;
    const created = await db.user.create({ data: { schoolId, username, ...fresh, roles: { create: [{ role }] } }, select: { id: true } });
    await db.staff.update({ where: { id: s.id }, data: { userId: created.id } });
    return true;
  };
  const free = { schoolId, isActive: true, userId: null };
  if (await staffLogin("teacher", "TEACHER", () => db.staff.findFirst({ where: { ...free, category: "TEACHER" }, orderBy: { id: "asc" }, select: { id: true } }))) logins.push({ role: "TEACHER", identifier: "teacher" });
  else missing.push("TEACHER");
  if (await staffLogin("accountant", "ACCOUNTANT", () => db.staff.findFirst({ where: free, orderBy: [{ category: "desc" }, { id: "asc" }], select: { id: true } }))) logins.push({ role: "ACCOUNTANT", identifier: "accountant" });
  else missing.push("ACCOUNTANT");

  // the student: the one saved before if still studying, else the first studying student with a
  // guardian — one whose class may log in ("students log in from class X", authenticate.ts) first,
  // else the student's own button would only say "student login is off for your class"
  const saved = readDemoLogins(school.demoLogins).find((l) => l.role === "STUDENT")?.identifier;
  const studying = { schoolId, status: "ACTIVE" as const, guardians: { some: {} } };
  const fromOrder = (await db.schoolSetting.findUnique({ where: { schoolId }, select: { studentLoginFromOrder: true } }))?.studentLoginFromOrder ?? null;
  const mayLogIn =
    fromOrder === null ? null : { ...studying, enrollments: { some: { status: "ACTIVE" as const, session: { isCurrent: true }, class: { order: { gte: fromOrder } } } } };
  const pick = (where: typeof studying | NonNullable<typeof mayLogIn>, code?: string) =>
    db.student.findFirst({ where: code ? { ...where, studentCode: code } : where, orderBy: { id: "asc" }, select: { id: true, studentCode: true, userId: true } });
  const allowed = mayLogIn ? ((saved ? await pick(mayLogIn, saved) : null) ?? (await pick(mayLogIn))) : null;
  const student = allowed ?? (saved ? await pick(studying, saved) : null) ?? (await pick(studying));
  if (student) {
    if (student.userId) await put(student.userId, "STUDENT");
    else {
      const taken = await byName(student.studentCode);
      const u = taken ?? (await db.user.create({ data: { schoolId, username: student.studentCode, ...fresh, roles: { create: [{ role: "STUDENT" }] } }, select: { id: true } }));
      if (taken) await put(taken.id, "STUDENT");
      await db.student.update({ where: { id: student.id }, data: { userId: u.id } });
    }
    // the button only for a student who can log in (the guardian below works either way)
    if (allowed) logins.push({ role: "STUDENT", identifier: student.studentCode });
    else missing.push("STUDENT");

    // the guardian: that student's guardian (the main one first)
    const g = await byName("guardian");
    if (g) await put(g.id, "GUARDIAN");
    else {
      const link = await db.studentGuardian.findFirst({ where: { studentId: student.id }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], select: { guardian: { select: { id: true, userId: true } } } });
      if (link?.guardian.userId) {
        await db.user.update({ where: { id: link.guardian.userId }, data: { username: "guardian" } });
        await put(link.guardian.userId, "GUARDIAN");
      } else if (link) {
        const u = await db.user.create({ data: { schoolId, username: "guardian", ...fresh, roles: { create: [{ role: "GUARDIAN" }] } }, select: { id: true } });
        await db.guardian.update({ where: { id: link.guardian.id }, data: { userId: u.id } });
      }
    }
    if (g || (await byName("guardian"))) logins.push({ role: "GUARDIAN", identifier: "guardian" });
    else missing.push("GUARDIAN");
  } else missing.push("STUDENT", "GUARDIAN");

  const ordered = readDemoLogins(logins);
  await db.school.update({ where: { id: schoolId }, data: { demoLogins: ordered } });
  return { logins: ordered, missing };
}
