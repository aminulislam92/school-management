// Daily staff attendance (ADMIN, US-4.2). Always called with `sdb`.
//   - one row per staff member per day (unique staffId + date); saving again edits it
//   - no attendance on a weekly day off (Settings) or a holiday, and none in the future
//   - who is listed: active staff who had joined by that day, plus anyone who already
//     has a row that day (so switching someone off later doesn't hide their history)
//   - approved leave (T8): the day sheet starts those staff as LEAVE (`onLeave`), and the month
//     grid shows LEAVE on their days that nobody marked, up to today. Nothing is written ahead
import "server-only";
import type { AttendanceStatus } from "@prisma/client";
import { dateOnly, isYmd, ymdOf } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { daysOfMonth, isAttendanceStatus, tally } from "@/server/services/attendance";
import { lateAbsentDays } from "@/server/services/staff-day";
import { offDays } from "@/server/school/off-days";
import { approvedLeaveDays } from "./leave";

export type { OffDay } from "@/server/school/off-days";

const staffSelect = { id: true, nameBn: true, nameEn: true, designation: true, isActive: true } as const;

/** The day sheet: who to mark, what is saved, and whether it is a day off. */
export async function staffAttendanceDay(sdb: SchoolDb, ymd: string) {
  const date = dateOnly(ymd);
  const [off, staff, rows, leave] = await Promise.all([
    offDays(sdb, ymd, ymd),
    sdb.staff.findMany({
      where: { OR: [{ isActive: true, OR: [{ joiningDate: null }, { joiningDate: { lte: date } }] }, { attendances: { some: { date } } }] },
      orderBy: [{ nameEn: "asc" }],
      select: staffSelect,
    }),
    sdb.staffAttendance.findMany({ where: { date }, select: { staffId: true, status: true } }),
    approvedLeaveDays(sdb, ymd, ymd),
  ]);
  const statusOf = new Map(rows.map((r) => [r.staffId, r.status]));
  return {
    off: off.get(ymd) ?? null,
    taken: rows.length > 0,
    staff: staff.map((s) => ({ ...s, status: statusOf.get(s.id) ?? null, onLeave: leave.has(s.id) })),
    tally: tally(rows.map((r) => r.status)),
  };
}
export type StaffAttendanceDay = Awaited<ReturnType<typeof staffAttendanceDay>>;

export type SaveAttendanceResult = { ok: true; changed: number } | { ok: false; error: string };

/**
 * Save one day: `marks` is staffId → status for everyone on the sheet.
 * `today` (Dhaka, "YYYY-MM-DD") comes from the caller so tests can fix it.
 */
export async function saveStaffAttendance(
  sdb: SchoolDb,
  schoolId: number,
  input: { date: string; marks: Record<number, string> },
  actorId: number,
  today: string,
): Promise<SaveAttendanceResult> {
  const { date: ymd, marks } = input;
  if (!isYmd(ymd)) return { ok: false, error: "date" };
  if (ymd > today) return { ok: false, error: "future" };
  const day = await staffAttendanceDay(sdb, ymd);
  if (day.off) return { ok: false, error: "offDay" };

  const onSheet = new Map(day.staff.map((s) => [s.id, s]));
  const entries = Object.entries(marks).map(([id, status]) => ({ staffId: Number(id), status }));
  if (entries.some((e) => !onSheet.has(e.staffId))) return { ok: false, error: "staff" };
  if (entries.some((e) => !isAttendanceStatus(e.status))) return { ok: false, error: "status" };
  const changes = entries.filter((e) => onSheet.get(e.staffId)!.status !== e.status) as { staffId: number; status: AttendanceStatus }[];
  if (changes.length === 0) return { ok: true, changed: 0 };

  // Log: { "Rahima Khatun": "PRESENT" → "LEAVE", ... } under the date.
  const label = (id: number) => `${onSheet.get(id)!.nameEn} #${id}`;
  const date = dateOnly(ymd);
  await sdb.$transaction(async (tx) => {
    for (const c of changes) {
      await tx.staffAttendance.upsert({
        where: { staffId_date: { staffId: c.staffId, date } },
        create: { schoolId, staffId: c.staffId, date, status: c.status },
        update: { status: c.status, source: "MANUAL" }, // a person marked it: the machines leave it alone (T23.5)
      });
    }
    await audit(tx, {
      schoolId, userId: actorId, action: day.taken ? "UPDATE" : "CREATE", entity: "StaffAttendance", entityId: ymd,
      before: Object.fromEntries(changes.map((c) => [label(c.staffId), onSheet.get(c.staffId)!.status])),
      after: Object.fromEntries(changes.map((c) => [label(c.staffId), c.status])),
    });
  });
  return { ok: true, changed: changes.length };
}

/** The month grid: every day, its day-off reason, and one row per staff member with totals. */
export async function staffAttendanceMonth(sdb: SchoolDb, ym: string, today: string) {
  const days = daysOfMonth(ym);
  const from = days[0];
  const to = days.at(-1)!;
  const [off, rows, first, leave, ta] = await Promise.all([
    offDays(sdb, from, to),
    sdb.staffAttendance.findMany({ where: { date: { gte: dateOnly(from), lte: dateOnly(to) } }, select: { staffId: true, date: true, status: true } }),
    sdb.staffAttendance.findFirst({ orderBy: { date: "asc" }, select: { date: true } }),
    approvedLeaveDays(sdb, from, to),
    sdb.timeAttendanceSetting.findFirst({ select: { lateToAbsent: true } }), // T23.5
  ]);
  const lateToAbsent = ta?.lateToAbsent ?? 0;
  const staff = await sdb.staff.findMany({
    where: { OR: [{ isActive: true, OR: [{ joiningDate: null }, { joiningDate: { lte: dateOnly(to) } }] }, { id: { in: [...new Set([...rows.map((r) => r.staffId), ...leave.keys()])] } }] },
    orderBy: [{ nameEn: "asc" }],
    select: staffSelect,
  });
  const cell = new Map(rows.map((r) => [`${r.staffId}:${ymdOf(r.date)}`, r.status]));
  // School days on which attendance was taken for nobody: the admin forgot. Only from the
  // first day the school ever took staff attendance (before that it simply wasn't used).
  const takenDays = new Set(rows.map((r) => ymdOf(r.date)));
  const start = first ? ymdOf(first.date) : null;
  const missed = start ? days.filter((d) => d >= start && d <= today && !off.has(d) && !takenDays.has(d)) : [];
  return {
    days: days.map((d) => ({ date: d, off: off.get(d) ?? null, future: d > today })),
    missed,
    lateToAbsent, // "N late days = 1 absent" (0 = off)
    staff: staff.map((s) => {
      // nobody marked the day, but the leave was approved: LEAVE (school days up to today)
      const onLeave = leave.get(s.id);
      const statuses = days.map((d) => cell.get(`${s.id}:${d}`) ?? (onLeave?.has(d) && d <= today && !off.has(d) ? ("LEAVE" as const) : null));
      const t = tally(statuses);
      return { ...s, statuses, tally: t, lateAbsent: lateAbsentDays(t.late, lateToAbsent) };
    }),
  };
}
