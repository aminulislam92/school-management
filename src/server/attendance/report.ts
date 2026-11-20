// Monthly attendance report of one section (US-5.3). Always called with `sdb`.
//   - who: "attendance.report" — ADMIN any section, CLASS_TEACHER only their own sections
//     (this session's assignment); checked here, next to the data
//   - rows: this session's students of the section (also those who left, if they have days in
//     the month), roll order; columns: every day of the month, days off / outside the session marked
//   - approved leave (T8.6) shows as LEAVE on unmarked school days up to today; "taken" and
//     "missed" days still come from what was actually saved
import "server-only";
import type { Role } from "@prisma/client";
import { dateOnly, ymdOf } from "@/lib/dates";
import { sessionTypeOf } from "@/server/academic/teachers";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays, type OffDay } from "@/server/school/off-days";
import { daysOfMonth, tally } from "@/server/services/attendance";
import { approvedStudentLeaveDays } from "./student-leave";

type Viewer = { id: number; roles: readonly Role[] };

/** Sections whose report this user may see, each with its current session. */
export async function reportSections(sdb: SchoolDb, user: Viewer) {
  const sessions = (
    await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true, type: true, name: true, startDate: true, endDate: true } })
  ).map((s) => ({ ...s, startDate: ymdOf(s.startDate), endDate: ymdOf(s.endDate) }));
  let only: number[] | null = null; // null = all (admin)
  if (!user.roles.includes("ADMIN")) {
    only = [];
    if (user.roles.includes("CLASS_TEACHER")) {
      const staff = await sdb.staff.findFirst({ where: { userId: user.id, isActive: true }, select: { id: true } });
      if (staff) {
        only = (await sdb.classTeacherAssignment.findMany({ where: { staffId: staff.id, sessionId: { in: sessions.map((s) => s.id) } }, select: { sectionId: true } })).map((a) => a.sectionId);
      }
    }
  }
  const sections = await sdb.section.findMany({
    where: { isActive: true, class: { isActive: true }, ...(only ? { id: { in: only } } : {}) },
    orderBy: [{ class: { order: "asc" } }, { shift: "asc" }, { version: "asc" }, { name: "asc" }],
    select: { id: true, name: true, class: { select: { nameBn: true, nameEn: true, level: true } } },
  });
  return sections
    .map((s) => ({ ...s, session: sessions.find((x) => x.type === sessionTypeOf(s.class.level)) ?? null }))
    .filter((s): s is typeof s & { session: NonNullable<typeof s.session> } => s.session !== null);
}
export type ReportSection = Awaited<ReturnType<typeof reportSections>>[number];

export type ReportDay = { date: string; off: OffDay | null; outside: boolean; future: boolean; present: number; marked: number };

/** The grid for one section and one month ("YYYY-MM"). */
export async function monthReport(sdb: SchoolDb, section: ReportSection, ym: string, today: string) {
  const days = daysOfMonth(ym);
  const from = days[0];
  const to = days.at(-1)!;
  const [off, first, enrollments] = await Promise.all([
    offDays(sdb, from, to),
    // The first day this section's attendance was ever taken this session: "missed" counts from there.
    sdb.attendance.findFirst({ where: { enrollment: { sectionId: section.id, sessionId: section.session.id } }, orderBy: { date: "asc" }, select: { date: true } }),
    sdb.enrollment.findMany({
      where: {
        sectionId: section.id,
        sessionId: section.session.id,
        // Everyone still here, and anyone who left but has days in this month.
        OR: [{ status: "ACTIVE", student: { status: "ACTIVE" } }, { attendances: { some: { date: { gte: dateOnly(from), lte: dateOnly(to) } } } }],
      },
      orderBy: [{ roll: "asc" }, { id: "asc" }],
      select: {
        id: true, roll: true, status: true,
        student: { select: { id: true, nameBn: true, nameEn: true, studentCode: true, status: true } },
        attendances: { where: { date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: { date: true, status: true } },
      },
    }),
  ]);

  const leave = await approvedStudentLeaveDays(sdb, enrollments.map((e) => e.id), from, to);
  const savedOn = new Set(enrollments.flatMap((e) => e.attendances.map((a) => ymdOf(a.date))));
  const rows = enrollments.map((e) => {
    const byDay = new Map(e.attendances.map((a) => [ymdOf(a.date), a.status]));
    const onLeave = leave.get(e.id);
    const statuses = days.map((d) => byDay.get(d) ?? (onLeave?.has(d) && d <= today && !off.has(d) ? ("LEAVE" as const) : null));
    return {
      enrollmentId: e.id, roll: e.roll, ...e.student,
      left: e.status !== "ACTIVE" || e.student.status !== "ACTIVE",
      statuses, tally: tally(statuses),
    };
  });

  const reportDays: ReportDay[] = days.map((d, i) => ({
    date: d,
    off: off.get(d) ?? null,
    outside: d < section.session.startDate || d > section.session.endDate,
    future: d > today,
    present: rows.filter((r) => r.statuses[i] === "PRESENT" || r.statuses[i] === "LATE").length,
    marked: savedOn.has(d) ? rows.filter((r) => r.statuses[i] !== null).length : 0, // a day nobody took stays "not taken"
  }));
  // School days with no attendance at all for this section — counted from the first day it was
  // ever taken (before that, the school simply wasn't using attendance yet).
  const start = first ? ymdOf(first.date) : null;
  const missed = start ? reportDays.filter((d) => d.date >= start && !d.off && !d.outside && !d.future && d.marked === 0).map((d) => d.date) : [];
  const taughtDays = reportDays.filter((d) => d.marked > 0).length;
  const overall = tally(rows.flatMap((r) => r.statuses));
  return { days: reportDays, rows, missed, taughtDays, overall };
}
export type MonthReport = Awaited<ReturnType<typeof monthReport>>;
