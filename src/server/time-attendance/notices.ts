// Time attendance's bell (T23.8), from the 5-minute job: the admins (timeAttendance.setup) hear of
//   - staff of a shift not in yet, 30 minutes after its start + grace — once a day per shift, only
//     on a school day and only when the machines worked (someone's punch counted); approved leave
//     and days already set aren't "missing"
//   - a machine that went silent during the school's day — once per silence
//   - last month's late days, on the 1st–3rd — once
// Rules of time: src/server/services/ta-notices.ts. Through `sdb`; never in a demo school (the
// job skips those).
import "server-only";
import { dateOnly, toDhakaYmd } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { notify } from "@/server/notifications/notify";
import { daysOfMonth } from "@/server/services/attendance";
import { lateAbsentDays } from "@/server/services/staff-day";
import { lateSummaryMonth, missingDue, offlineDue } from "@/server/services/ta-notices";
import { offDays } from "@/server/school/off-days";
import { approvedLeaveDays } from "@/server/staff/leave";
import { minutesOf } from "./ta-rules";
import { taSettings } from "./ta-settings";

const TO = { permission: "timeAttendance.setup" } as const;

export async function taNotices(sdb: SchoolDb, schoolId: number, now: Date) {
  const today = toDhakaYmd(now);
  const told = { missing: 0, offline: 0, late: 0 };
  const s = await taSettings(sdb);

  // staff not in yet
  if (!(await offDays(sdb, today, today)).has(today)) {
    const date = dateOnly(today);
    const worked = await sdb.staffAttendance.count({ where: { date, source: "MACHINE", status: { in: ["PRESENT", "LATE"] } } });
    if (worked > 0) {
      const leave = await approvedLeaveDays(sdb, today, today);
      for (const shift of ["MORNING", "DAY"] as const) {
        const start = minutesOf(shift === "DAY" ? s.dayStart : s.morningStart);
        if (!missingDue(now, start, s.graceMinutes)) continue;
        const staff = await sdb.staff.findMany({
          where: { isActive: true, dutyShift: shift, attendanceIdentity: { isNot: null }, OR: [{ joiningDate: null }, { joiningDate: { lte: date } }], attendances: { none: { date } } },
          orderBy: { nameEn: "asc" },
          select: { id: true, nameBn: true, nameEn: true },
        });
        const missing = staff.filter((x) => !leave.has(x.id));
        if (!missing.length) continue;
        const names = missing.slice(0, 3).map((x) => x.nameBn || x.nameEn).join(", ") + (missing.length > 3 ? " …" : "");
        told.missing += await notify(sdb, { schoolId, to: TO, kind: "ta.staffMissing", params: { n: missing.length, names, shift }, link: `/admin/time-attendance/staff?date=${today}`, refKey: `ta-missing:${today}:${shift}` });
      }
    }
  }

  // machines gone silent
  const devices = await sdb.attendanceDevice.findMany({ where: { isActive: true, lastSeenAt: { not: null } }, select: { id: true, name: true, lastSeenAt: true } });
  for (const d of devices) {
    if (!offlineDue(d.lastSeenAt, now)) continue;
    told.offline += await notify(sdb, { schoolId, to: TO, kind: "ta.deviceOffline", params: { name: d.name, since: d.lastSeenAt!.toISOString() }, link: "/admin/time-attendance/devices", refKey: `ta-offline:${d.id}:${d.lastSeenAt!.getTime()}` });
  }

  // last month's late days
  const ym = lateSummaryMonth(today);
  if (ym) {
    const days = daysOfMonth(ym);
    const late = await sdb.staffAttendance.groupBy({ by: ["staffId"], where: { status: "LATE", date: { gte: dateOnly(days[0]), lte: dateOnly(days.at(-1)!) } }, _count: { _all: true } });
    if (late.length) {
      const lateDays = late.reduce((t, r) => t + r._count._all, 0);
      const cut = late.reduce((t, r) => t + lateAbsentDays(r._count._all, s.lateToAbsent), 0);
      told.late += await notify(sdb, { schoolId, to: TO, kind: "ta.lateSummary", params: { month: ym, staff: late.length, days: lateDays, cut }, link: `/admin/time-attendance/monthly?month=${ym}`, refKey: `ta-late:${ym}` });
    }
  }
  return told;
}
