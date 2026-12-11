// Daily student attendance (US-5.1). Always called with `sdb`.
//   - one row per enrollment per day (unique enrollmentId + date); saving again the same day edits it
//   - who may take it: ADMIN any section; CLASS_TEACHER their own section; TEACHER the sections
//     they teach a subject in (T2.14 assignments, current session) — checked here, next to the data
//   - not on a weekly day off or a holiday, not in the future
//   - an earlier day (inside the current session) only with "attendance.editPast" (ADMIN),
//     and every such change is written to the AuditLog (US-5.1, T3.2)
//   - approved student leave (T8.6): the sheet marks those students `onLeave` (they start as LEAVE)
import "server-only";
import type { AttendanceStatus, Role } from "@prisma/client";
import { dateOnly, isYmd, ymdOf } from "@/lib/dates";
import { sessionTypeOf } from "@/server/academic/teachers";
import { audit } from "@/server/audit";
import { can } from "@/server/auth/permissions";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { isAttendanceStatus, tally } from "@/server/services/attendance";
import { approvedStudentLeaveDays } from "./student-leave";

export type Taker = { id: number; roles: readonly Role[] };

/** The sections this user may take attendance for, with the session each one uses now. */
export async function mySections(sdb: SchoolDb, user: Taker, today: string) {
  const sessions = (
    await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, type: true, name: true, startDate: true } })
  ).map((x) => ({ ...x, startDate: ymdOf(x.startDate) }));
  let only: Set<number> | null = null; // null = all sections (admin)
  if (!user.roles.includes("ADMIN")) {
    only = new Set();
    const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
    if (staff) {
      const where = { staffId: staff.id, sessionId: { in: sessions.map((s) => s.id) } };
      const [ct, st] = await Promise.all([
        user.roles.includes("CLASS_TEACHER") ? sdb.classTeacherAssignment.findMany({ where, select: { sectionId: true } }) : [],
        user.roles.includes("TEACHER") ? sdb.teacherSubjectAssignment.findMany({ where, select: { sectionId: true } }) : [],
      ]);
      for (const a of [...ct, ...st]) only.add(a.sectionId);
    }
  }
  const sections = await sdb.section.findMany({
    where: { isActive: true, class: { isActive: true }, ...(only ? { id: { in: [...only] } } : {}) },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { version: "asc" }, { name: "asc" }],
    select: { id: true, name: true, shift: true, version: true, class: { select: { nameBn: true, nameEn: true, level: true } }, group: { select: { nameBn: true, nameEn: true } } },
  });
  const withSession = sections
    .map((s) => ({ ...s, session: sessions.find((x) => x.type === sessionTypeOf(s.class.level)) ?? null }))
    .filter((s) => s.session !== null);
  // Students and today's rows per section, for the cards ("32 students · taken").
  const ids = withSession.map((s) => s.id);
  const [counts, taken] = await Promise.all([
    sdb.enrollment.groupBy({ by: ["sectionId"], where: { sectionId: { in: ids }, status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } }, _count: { _all: true } }),
    // taken = a teacher saved it; the machines' rows (T23.6) don't count
    sdb.attendance.findMany({ where: { date: dateOnly(today), source: "MANUAL", enrollment: { sectionId: { in: ids } } }, select: { enrollment: { select: { sectionId: true } } } }),
  ]);
  const takenIn = new Set(taken.map((t) => t.enrollment.sectionId));
  return withSession.map((s) => ({
    ...s,
    session: s.session!,
    students: counts.find((c) => c.sectionId === s.id)?._count._all ?? 0,
    takenToday: takenIn.has(s.id),
  }));
}
export type MySection = Awaited<ReturnType<typeof mySections>>[number];

/** Is this one of the user's sections? (The same rule as the list, for actions and direct links.) */
export async function mayTake(sdb: SchoolDb, user: Taker, sectionId: number, today: string) {
  return (await mySections(sdb, user, today)).find((s) => s.id === sectionId) ?? null;
}

/** One section on one day: students in roll order, what is saved, and whether it's a day off. */
export async function attendanceSheet(sdb: SchoolDb, section: { id: number; session: { id: number } }, ymd: string) {
  const date = dateOnly(ymd);
  const [off, rows] = await Promise.all([
    offDays(sdb, ymd, ymd),
    sdb.enrollment.findMany({
      where: { sectionId: section.id, sessionId: section.session.id, status: "ACTIVE", student: { status: "ACTIVE" } },
      orderBy: [{ roll: "asc" }, { id: "asc" }],
      select: {
        id: true, roll: true,
        student: { select: { id: true, nameBn: true, nameEn: true, studentCode: true } },
        attendances: { where: { date }, select: { status: true, source: true, inAt: true, updatedAt: true, takenBy: { select: { staff: { select: { nameBn: true, nameEn: true } }, email: true, phone: true } } } },
      },
    }),
  ]);
  const leave = await approvedStudentLeaveDays(sdb, rows.map((r) => r.id), ymd, ymd);
  // taken / last saved: a teacher's save, not the machines' rows (T23.6)
  const saved = rows.flatMap((r) => r.attendances).filter((a) => a.source === "MANUAL");
  const last = saved.filter((a) => a.takenBy).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  return {
    off: off.get(ymd) ?? null,
    taken: saved.length > 0,
    lastSaved: last?.takenBy ? { at: last.updatedAt, by: last.takenBy.staff ?? { nameBn: null, nameEn: last.takenBy.email ?? last.takenBy.phone ?? "—" } } : null,
    students: rows.map((r) => ({ enrollmentId: r.id, roll: r.roll, ...r.student, status: r.attendances[0]?.status ?? null, onLeave: leave.has(r.id), inAt: r.attendances[0]?.inAt ?? null })),
    tally: tally(rows.map((r) => r.attendances[0]?.status ?? null)),
  };
}

/** May this user open (and save) an earlier day? */
export const canEditPast = (user: Taker) => can(user.roles, "attendance.editPast");

/** `nowAbsent` / `noLongerAbsent`: enrollments whose mark just changed to / away from ABSENT (for the SMS, T5.8). */
export type SaveResult = { ok: true; changed: number; absent: number; nowAbsent: number[]; noLongerAbsent: number[] } | { ok: false; error: string };

/**
 * Save a section's day. `marks` is enrollmentId → status for everyone on the sheet.
 * `today` (Dhaka "YYYY-MM-DD") comes from the caller so tests can fix it.
 */
export async function saveAttendance(
  sdb: SchoolDb,
  schoolId: number,
  user: Taker,
  input: { sectionId: number; date: string; marks: Record<number, string> },
  today: string,
): Promise<SaveResult> {
  if (!isYmd(input.date)) return { ok: false, error: "date" };
  if (input.date > today) return { ok: false, error: "future" };
  const past = input.date < today;
  if (past && !canEditPast(user)) return { ok: false, error: "past" };
  const section = await mayTake(sdb, user, input.sectionId, today);
  if (!section) return { ok: false, error: "section" };
  // Earlier days: only inside this session (the sheet lists this session's students).
  if (input.date < section.session.startDate) return { ok: false, error: "beforeSession" };
  const sheet = await attendanceSheet(sdb, section, input.date);
  if (sheet.off) return { ok: false, error: "offDay" };

  const onSheet = new Map(sheet.students.map((s) => [s.enrollmentId, s]));
  const entries = Object.entries(input.marks).map(([id, status]) => ({ enrollmentId: Number(id), status }));
  if (entries.some((e) => !onSheet.has(e.enrollmentId))) return { ok: false, error: "student" };
  if (entries.some((e) => !isAttendanceStatus(e.status))) return { ok: false, error: "status" };
  const changes = entries.filter((e) => onSheet.get(e.enrollmentId)!.status !== e.status) as { enrollmentId: number; status: AttendanceStatus }[];
  const absent = entries.filter((e) => e.status === "ABSENT").length;
  if (changes.length === 0) return { ok: true, changed: 0, absent, nowAbsent: [], noLongerAbsent: [] };

  const date = dateOnly(input.date);
  await sdb.$transaction(async (tx) => {
    if (past) {
      // "Roll 2 · Karim Hossain (2026-0002)": "ABSENT" → "LATE" — readable, only the changed students.
      const label = (id: number) => {
        const st = onSheet.get(id)!;
        return `Roll ${st.roll} · ${st.nameEn} (${st.studentCode})`;
      };
      await audit(tx, {
        schoolId, userId: user.id, action: sheet.taken ? "UPDATE" : "CREATE", entity: "Attendance",
        entityId: `${input.date} · ${section.class.nameEn} ${section.name}`,
        before: Object.fromEntries(changes.map((c) => [label(c.enrollmentId), onSheet.get(c.enrollmentId)!.status])),
        after: Object.fromEntries(changes.map((c) => [label(c.enrollmentId), c.status])),
      });
    }
    for (const c of changes) {
      await tx.attendance.upsert({
        where: { enrollmentId_date: { enrollmentId: c.enrollmentId, date } },
        create: { schoolId, enrollmentId: c.enrollmentId, date, status: c.status, takenById: user.id },
        update: { status: c.status, takenById: user.id, source: "MANUAL" }, // the teacher decides; the machines leave it alone (T23.6)
      });
    }
  });
  return {
    ok: true, changed: changes.length, absent,
    nowAbsent: changes.filter((c) => c.status === "ABSENT").map((c) => c.enrollmentId),
    noLongerAbsent: changes.filter((c) => c.status !== "ABSENT" && onSheet.get(c.enrollmentId)!.status === "ABSENT").map((c) => c.enrollmentId),
  };
}
