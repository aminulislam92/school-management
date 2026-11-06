// The school panel's home numbers (T5.18, US-10.1), each part for those who may see it:
//   school   (ADMIN)                 students studying, staff, today's attendance, SMS credits,
//                                     the subscription and how many days are left
//   money    (report.finance)        collected today and this month, what is owed in all
//   pending  (attendance.take)       the user's own sections whose attendance isn't taken today
// Always `sdb`. Counted fresh on every visit (no cache: these are today's numbers).
import "server-only";
import { addDays, dateOnly } from "@/lib/dates";
import { mySections, type Taker } from "@/server/attendance/attendance";
import type { SchoolDb } from "@/server/db/school-db";
import { collectionReport, duesReport } from "@/server/fees/reports";
import { offDays } from "@/server/school/off-days";
import { tally } from "@/server/services/attendance";
import { currentSubscription, subscriptionAccess } from "@/server/services/subscription-state";

const studying = { status: "ACTIVE" as const, session: { isCurrent: true }, student: { status: "ACTIVE" as const } };

export async function schoolOverview(sdb: SchoolDb, today: string, now: Date) {
  const [students, staff, marks, sectionsWithStudents, off, setting, subs] = await Promise.all([
    sdb.enrollment.count({ where: studying }),
    sdb.staff.count({ where: { isActive: true } }),
    sdb.attendance.findMany({ where: { date: dateOnly(today), enrollment: studying }, select: { status: true, enrollment: { select: { sectionId: true } } } }),
    sdb.enrollment.groupBy({ by: ["sectionId"], where: studying }),
    offDays(sdb, today, today),
    sdb.schoolSetting.findFirst({ select: { smsCreditBalance: true } }),
    sdb.subscription.findMany({ where: { status: { not: "CANCELLED" } }, select: { id: true, status: true, startsAt: true, endsAt: true, graceEndsAt: true, plan: { select: { name: true } } } }),
  ]);
  const access = subscriptionAccess(subs, now);
  const sub = currentSubscription(subs, now).current;
  const t = tally(marks.map((m) => m.status));
  const taken = new Set(marks.map((m) => m.enrollment.sectionId));
  return {
    students, staff,
    attendance: { ...t, sections: sectionsWithStudents.length, sectionsTaken: taken.size, off: off.get(today) ?? null },
    smsCredits: setting?.smsCreditBalance ?? 0,
    // status and phase as of now (also before tonight's job has moved it on)
    subscription: sub && { plan: sub.plan.name, status: access.status ?? sub.status, phase: access.phase, endsAt: sub.endsAt, graceEndsAt: access.graceEndsAt, daysLeft: access.phase === "grace" || access.phase === "suspended" ? null : access.daysLeft, graceDaysLeft: access.phase === "grace" ? access.daysLeft : null },
  };
}

export async function moneyOverview(sdb: SchoolDb, today: string) {
  const sessions = await sdb.academicSession.findMany({ where: { isCurrent: true }, select: { id: true } });
  const [day, month, dues] = await Promise.all([
    collectionReport(sdb, { from: today, to: today }),
    collectionReport(sdb, { from: `${today.slice(0, 7)}-01`, to: today }),
    duesReport(sdb, { sessionIds: sessions.map((s) => s.id) }),
  ]);
  return {
    today: { total: day.total, count: day.count },
    month: { total: month.total, count: month.count },
    dues: { total: dues.total, students: dues.rows.filter((r) => !r.left).length },
    // yesterday too, so the number doesn't look empty early in the morning
    yesterday: (await collectionReport(sdb, { from: addDays(today, -1), to: addDays(today, -1) })).total,
  };
}

/** The user's sections that still need today's attendance (none on a day off). */
export async function pendingAttendance(sdb: SchoolDb, user: Taker, today: string) {
  const [sections, off] = await Promise.all([mySections(sdb, user, today), offDays(sdb, today, today)]);
  if (off.get(today)) return { off: off.get(today)!, sections: [] };
  return { off: null, sections: sections.filter((s) => s.students > 0 && !s.takenToday) };
}
