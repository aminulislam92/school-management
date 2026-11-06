// Students absent many school days in a row (T5.8a), from the attendance records. Always `sdb`.
// The rule itself (what counts, what breaks it) is in services/absence-streak.ts.
import "server-only";
import { addDays, dateOnly, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { absentStreak, DEFAULT_STREAK_DAYS, lookbackDays } from "@/server/services/absence-streak";
import { mySections, type Taker } from "./attendance";

export const streakLimit = async (sdb: SchoolDb) => (await sdb.schoolSetting.findFirst({ select: { absentStreakDays: true } }))?.absentStreakDays ?? DEFAULT_STREAK_DAYS;

/** Each enrollment's current streak (up to `today`). Enrollments with none are left out. */
export async function absenceStreaks(sdb: SchoolDb, enrollmentIds: readonly number[], today: string, limit: number) {
  const out = new Map<number, { days: number; since: string }>();
  if (enrollmentIds.length === 0) return out;
  const rows = await sdb.attendance.findMany({
    where: { enrollmentId: { in: [...enrollmentIds] }, date: { gte: dateOnly(addDays(today, -lookbackDays(limit))), lte: dateOnly(today) } },
    orderBy: [{ enrollmentId: "asc" }, { date: "desc" }],
    select: { enrollmentId: true, date: true, status: true },
  });
  const by = new Map<number, { date: string; status: (typeof rows)[number]["status"] }[]>();
  for (const r of rows) (by.get(r.enrollmentId) ?? by.set(r.enrollmentId, []).get(r.enrollmentId)!).push({ date: ymdOf(r.date), status: r.status });
  for (const [id, marks] of by) {
    const s = absentStreak(marks);
    if (s.days > 0) out.set(id, { days: s.days, since: s.since! });
  }
  return out;
}

/** For the dashboard: who has been absent `limit`+ school days in a row, in the sections this user may take. */
export async function longAbsentees(sdb: SchoolDb, user: Taker, today: string) {
  const [limit, sections] = await Promise.all([streakLimit(sdb), mySections(sdb, user, today)]);
  const enrollments = await sdb.enrollment.findMany({
    where: { sectionId: { in: sections.map((s) => s.id) }, status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } },
    select: {
      id: true, roll: true, section: { select: { name: true } }, class: { select: { nameBn: true, nameEn: true, order: true } },
      student: { select: { id: true, nameBn: true, nameEn: true, guardians: { select: { guardian: { select: { phone: true } } }, orderBy: [{ isPrimary: "desc" }, { id: "asc" }], take: 1 } } },
    },
  });
  const streaks = await absenceStreaks(sdb, enrollments.map((e) => e.id), today, limit);
  const rows = enrollments
    .filter((e) => (streaks.get(e.id)?.days ?? 0) >= limit)
    .map((e) => ({ ...e, phone: e.student.guardians[0]?.guardian.phone ?? null, ...streaks.get(e.id)! }))
    .sort((a, b) => b.days - a.days || a.class.order - b.class.order || a.roll - b.roll);
  return { limit, rows };
}

/** Students who left in the current session, by how they left (dropouts counted apart). */
export async function leftThisSession(sdb: SchoolDb) {
  const session = await sdb.academicSession.findFirst({ where: { isCurrent: true }, orderBy: { startDate: "asc" }, select: { startDate: true } });
  if (!session) return { TC: 0, DROPOUT: 0, OTHER: 0 };
  const g = await sdb.student.groupBy({ by: ["leftKind"], where: { status: "LEFT", leftAt: { gte: session.startDate } }, _count: { _all: true } });
  const n = (k: string) => g.filter((x) => (x.leftKind ?? "TC") === k).reduce((t, x) => t + x._count._all, 0);
  return { TC: n("TC"), DROPOUT: n("DROPOUT"), OTHER: n("OTHER") };
}
