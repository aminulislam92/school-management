// The portal home's numbers for the chosen child (T5.14): today's mark, this month's and this
// year's attendance rate, what is owed (when fees may be seen) and the newest result the family
// may see (published, and its time has come: isVisible). Always through `sdb` and `p.child`.
import "server-only";
import { dateOnly } from "@/lib/dates";
import { studentAttendance } from "@/server/attendance/student";
import { studentDues } from "@/server/fees/student-fees";
import { studentResults } from "@/server/results/student-results";
import { offDays } from "@/server/school/off-days";
import type { Portal } from "./children";
import { portalFeesAllowed } from "./fees";

/** Fees in the portal: the plan has the fees module, and this user may see them. */
export const feesAllowed = async (p: Portal) => p.features.has("fees") && (await portalFeesAllowed(p.sdb, p.user.roles));

export async function portalSummary(p: Portal, today: string, now: Date) {
  const c = p.child!;
  const [mark, off, att, fees, results] = await Promise.all([
    // only what the school's plan has (T6.6)
    c.enrollmentId && p.features.has("attendance") ? p.sdb.attendance.findUnique({ where: { enrollmentId_date: { enrollmentId: c.enrollmentId, date: dateOnly(today) } }, select: { status: true } }) : null,
    offDays(p.sdb, today, today),
    p.features.has("attendance") ? studentAttendance(p.sdb, c.studentId, today.slice(0, 7), today) : null,
    feesAllowed(p),
    p.features.has("exams") ? studentResults(p.sdb, c.studentId, now) : [],
  ]);
  const dues = fees ? await studentDues(p.sdb, c.studentId) : null;
  const latest = results[0]?.results.at(-1) ?? null;
  return {
    today: mark?.status ?? null,
    todayOff: off.get(today) ?? null,
    month: att?.monthTally ?? null,
    session: att?.sessionTally ?? null,
    dues: dues ? { due: dues.due, months: dues.months.length, late: dues.late } : null,
    latest: latest && { resultId: latest.resultId, kind: latest.kind, exam: latest.exam, gpa: latest.gpa, graded: latest.graded, letter: latest.letter, passed: latest.passed, merit: latest.merit },
  };
}
