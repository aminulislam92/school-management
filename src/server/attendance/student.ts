// One student's attendance (US-5.x): a month calendar, the month and session totals and the
// absent days. Used by the student profile (admin) and, later, the student/guardian portal.
// Always called with `sdb`; the caller has already checked the viewer may see this student.
import "server-only";
import type { AttendanceStatus } from "@prisma/client";
import { ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { offDays, type OffDay } from "@/server/school/off-days";
import { addMonthsYm, daysOfMonth, isYm, tally } from "@/server/services/attendance";
import { approvedStudentLeaveDays } from "./student-leave";

export type CalendarDay = { date: string; status: AttendanceStatus | null; off: OffDay | null; outside: boolean; future: boolean; missed: boolean; inAt: Date | null };

/**
 * `ym` picks the month ("YYYY-MM"); the enrollment is the one whose session contains that month,
 * else the newest. Without `ym`: this month if it is inside that session, else the session's last month.
 */
export async function studentAttendance(sdb: SchoolDb, studentId: number, ym: string | undefined, today: string) {
  const enrollments = await sdb.enrollment.findMany({
    where: { studentId },
    orderBy: [{ session: { startDate: "desc" } }, { id: "desc" }],
    select: { id: true, session: { select: { id: true, name: true, startDate: true, endDate: true } }, class: { select: { nameBn: true, nameEn: true } }, section: { select: { name: true } } },
  });
  if (enrollments.length === 0) return null;
  const span = (e: (typeof enrollments)[number]) => ({ from: ymdOf(e.session.startDate), to: ymdOf(e.session.endDate) });
  const wanted = ym && isYm(ym) ? ym : null;
  const enrollment = (wanted && enrollments.find((e) => span(e).from.slice(0, 7) <= wanted && wanted <= span(e).to.slice(0, 7))) || enrollments[0];
  const { from, to } = span(enrollment);
  // The month to show: asked for, else this month (kept inside the session).
  let month = wanted ?? today.slice(0, 7);
  if (month < from.slice(0, 7)) month = from.slice(0, 7);
  if (month > to.slice(0, 7)) month = to.slice(0, 7);

  const days = daysOfMonth(month);
  const [rows, off, leave] = await Promise.all([
    sdb.attendance.findMany({ where: { enrollmentId: enrollment.id }, orderBy: { date: "asc" }, select: { date: true, status: true, inAt: true } }),
    offDays(sdb, days[0], days.at(-1)!),
    approvedStudentLeaveDays(sdb, [enrollment.id], days[0], days.at(-1)!),
  ]);
  const byDay = new Map(rows.map((r) => [ymdOf(r.date), r.status]));
  const inOf = new Map(rows.map((r) => [ymdOf(r.date), r.inAt])); // T23.7: the machine's time

  // "Not taken" only counts from the first day this student's attendance was ever taken.
  const firstDay = rows.length ? ymdOf(rows[0].date) : null;
  const calendar: CalendarDay[] = days.map((d) => {
    // approved leave (T8.6) on a school day nobody marked, up to today: LEAVE
    const onLeave = leave.get(enrollment.id)?.has(d) && d <= today && !off.has(d) && d >= from && d <= to;
    const day = { date: d, status: byDay.get(d) ?? (onLeave ? ("LEAVE" as const) : null), off: off.get(d) ?? null, outside: d < from || d > to, future: d > today };
    return { ...day, inAt: inOf.get(d) ?? null, missed: !day.status && !day.off && !day.outside && !day.future && firstDay !== null && d >= firstDay };
  });

  // Each month from the first one with attendance up to now, with its rate — an overview and navigation.
  const months: { ym: string; rate: number | null; absent: number }[] = [];
  const firstMonth = rows.length ? ymdOf(rows[0].date).slice(0, 7) : null;
  for (let m = firstMonth ?? "9999-12"; m <= to.slice(0, 7) && m <= today.slice(0, 7); m = addMonthsYm(m, 1)) {
    const t = tally(rows.filter((r) => ymdOf(r.date).startsWith(m)).map((r) => r.status));
    months.push({ ym: m, rate: t.rate, absent: t.absent });
  }

  return {
    session: enrollment.session.name,
    class: enrollment.class,
    section: enrollment.section.name,
    sessions: enrollments.map((e) => ({ name: e.session.name, firstMonth: span(e).from.slice(0, 7) })),
    month,
    prev: month > from.slice(0, 7) ? addMonthsYm(month, -1) : null,
    next: month < to.slice(0, 7) && month < today.slice(0, 7) ? addMonthsYm(month, 1) : null,
    calendar,
    monthTally: tally(calendar.map((d) => d.status)),
    sessionTally: tally(rows.map((r) => r.status)),
    months,
    // Newest first: the days a parent call is about.
    absentDays: rows.filter((r) => r.status === "ABSENT").map((r) => ymdOf(r.date)).reverse(),
  };
}
export type StudentAttendance = NonNullable<Awaited<ReturnType<typeof studentAttendance>>>;
