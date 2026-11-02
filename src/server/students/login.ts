// Student portal logins (ADMIN, US-1.3). Always called with `sdb`.
//   - the login id is the Student ID (User.username = Student.studentCode)
//   - a temporary password is shown ONCE; the student must change it at first login
//   - only for students the school allows: Settings "students log in from class X",
//     checked against the student's class in the current session (same rule as the login itself)
// Password reset and switching a login off/on reuse src/server/users/users.ts.
import "server-only";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/auth/password";
import type { SchoolDb } from "@/server/db/school-db";
import { studentLoginAllowed } from "@/server/services/student-login";
import { generateTempPassword } from "@/server/super/schools";

/** Why a student can't get a login (yet). */
export type NoLoginReason = "studentLoginOff" | "belowClass" | "notEnrolled" | "left";

const currentEnrollment = { where: { status: "ACTIVE", session: { isCurrent: true } }, orderBy: { id: "desc" }, take: 1, select: { class: { select: { order: true } } } } as const;

/** The school's "from class X" setting, with that class's names for messages. */
export async function studentLoginSetting(sdb: SchoolDb) {
  const s = await sdb.schoolSetting.findFirst({ select: { studentLoginFromOrder: true } });
  const fromOrder = s?.studentLoginFromOrder ?? null;
  const fromClass = fromOrder === null ? null : await sdb.schoolClass.findFirst({ where: { order: fromOrder }, select: { nameBn: true, nameEn: true } });
  return { fromOrder, fromClass };
}

function reasonFor(fromOrder: number | null, status: string, classOrder: number | null): NoLoginReason | null {
  if (status !== "ACTIVE") return "left";
  if (fromOrder === null) return "studentLoginOff";
  if (classOrder === null) return "notEnrolled";
  return studentLoginAllowed(fromOrder, classOrder) ? null : "belowClass";
}

/** For the student profile: their login (if any) and whether one may be made. */
export async function studentLoginState(sdb: SchoolDb, studentId: number) {
  const [s, setting] = await Promise.all([
    sdb.student.findUnique({
      where: { id: studentId },
      select: {
        id: true, studentCode: true, status: true,
        user: { select: { id: true, username: true, isActive: true, lastLoginAt: true, mustChangePassword: true, lockedUntil: true } },
        enrollments: currentEnrollment,
      },
    }),
    studentLoginSetting(sdb),
  ]);
  if (!s) return null;
  return { user: s.user, reason: reasonFor(setting.fromOrder, s.status, s.enrollments[0]?.class.order ?? null), fromClass: setting.fromClass };
}

export type StudentLoginResult = { ok: true; username: string; tempPassword: string } | { ok: false; error: string };

/** Make one student's login. Inside a transaction when called from the bulk version. */
async function makeLogin(sdb: SchoolDb, schoolId: number, s: { id: number; studentCode: string; nameEn: string }, actorId: number): Promise<StudentLoginResult> {
  const clash = await sdb.user.findFirst({ where: { username: s.studentCode }, select: { id: true } });
  if (clash) return { ok: false, error: "loginTaken" };
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  try {
    await sdb.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { schoolId, username: s.studentCode, passwordHash, mustChangePassword: true, roles: { create: { role: "STUDENT" } } },
      });
      await tx.student.update({ where: { id: s.id }, data: { userId: u.id } });
      await audit(tx, { schoolId, userId: actorId, action: "CREATE", entity: "User", entityId: u.id, after: { student: `${s.nameEn} (${s.studentCode})`, roles: ["STUDENT"], login: s.studentCode } });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { ok: false, error: "loginTaken" };
    throw e;
  }
  return { ok: true, username: s.studentCode, tempPassword };
}

export async function createStudentLogin(sdb: SchoolDb, schoolId: number, studentId: number, actorId: number): Promise<StudentLoginResult> {
  const [s, setting] = await Promise.all([
    sdb.student.findUnique({ where: { id: studentId }, select: { id: true, studentCode: true, nameEn: true, status: true, userId: true, enrollments: currentEnrollment } }),
    studentLoginSetting(sdb),
  ]);
  if (!s) return { ok: false, error: "notFound" };
  if (s.userId) return { ok: false, error: "hasLogin" };
  const why = reasonFor(setting.fromOrder, s.status, s.enrollments[0]?.class.order ?? null);
  if (why) return { ok: false, error: why };
  return makeLogin(sdb, schoolId, s, actorId);
}

/** Sections of the current session(s) whose class may log in, for the bulk page. */
export async function loginSections(sdb: SchoolDb) {
  const { fromOrder, fromClass } = await studentLoginSetting(sdb);
  if (fromOrder === null) return { fromClass, sections: [] };
  const sections = await sdb.section.findMany({
    where: { isActive: true, class: { isActive: true, order: { gte: fromOrder } } },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { version: "asc" }, { name: "asc" }],
    select: { id: true, name: true, class: { select: { nameBn: true, nameEn: true } } },
  });
  return { fromClass, sections };
}

/** One section's current students and their logins. */
export async function sectionLogins(sdb: SchoolDb, sectionId: number) {
  const { fromOrder } = await studentLoginSetting(sdb);
  const rows = await sdb.enrollment.findMany({
    where: { sectionId, status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } },
    orderBy: [{ roll: "asc" }, { id: "asc" }],
    select: {
      roll: true,
      class: { select: { order: true } },
      student: { select: { id: true, studentCode: true, nameBn: true, nameEn: true, user: { select: { id: true, isActive: true, lastLoginAt: true, mustChangePassword: true } } } },
    },
  });
  return rows.map((r) => ({ roll: r.roll, ...r.student, allowed: studentLoginAllowed(fromOrder, r.class.order) }));
}

export type LoginSlip = { studentId: number; nameBn: string; nameEn: string; roll: number; username: string; tempPassword: string };

/** Logins for every student of a section who doesn't have one yet. Returns the slips to print. */
export async function createSectionLogins(sdb: SchoolDb, schoolId: number, sectionId: number, actorId: number): Promise<{ ok: true; slips: LoginSlip[]; failed: number } | { ok: false; error: string }> {
  const sec = await sdb.section.findUnique({ where: { id: sectionId }, select: { id: true, isActive: true } });
  if (!sec || !sec.isActive) return { ok: false, error: "notFound" };
  const students = (await sectionLogins(sdb, sectionId)).filter((s) => !s.user);
  if (students.length === 0) return { ok: false, error: "nobody" };
  if (!students.some((s) => s.allowed)) return { ok: false, error: "belowClass" };
  const slips: LoginSlip[] = [];
  let failed = 0;
  for (const s of students.filter((x) => x.allowed)) {
    const r = await makeLogin(sdb, schoolId, s, actorId);
    if (r.ok) slips.push({ studentId: s.id, nameBn: s.nameBn, nameEn: s.nameEn, roll: s.roll, username: r.username, tempPassword: r.tempPassword });
    else failed++;
  }
  return { ok: true, slips, failed };
}

/** "http://demo.localhost:3000/login" — this school's login page, for the slips. */
export async function schoolLoginUrl() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  return `${proto}://${h.get("host") ?? "localhost:3000"}/login`;
}
