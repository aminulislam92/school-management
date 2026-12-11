// Time attendance's reports (T23.7). Through `sdb`; no punch content beyond time and way.
//   - liveBoard: today so far — staff in / late / not yet / on leave, students who punched,
//     machines online, the latest punches (with whether they counted)
//   - staffMonth: the month per staff member — the grid's totals plus minutes late / early,
//     hours worked, half days, "N late = 1 absent"
//   - sectionDay: one section's students on one day — in, out, status, from the machine or the teacher
//   - myStaffMonth: a staff member's own days this month (their profile page)
import "server-only";
import { dateOnly, dhakaDayEnd, dhakaDayStart, ymdOf } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { daysOfMonth } from "@/server/services/attendance";
import { monthMinutes } from "@/server/services/ta-month";
import { approvedLeaveDays } from "@/server/staff/leave";
import { staffAttendanceMonth } from "@/server/staff/attendance";
import { ONLINE_MS } from "./devices";
import { taSettings } from "./ta-settings";

export async function liveBoard(sdb: SchoolDb, ymd: string, now: Date) {
  const date = dateOnly(ymd);
  const [settings, staff, staffRows, leave, students, studentRows, devices, punches] = await Promise.all([
    taSettings(sdb),
    sdb.attendanceIdentity.findMany({ where: { staff: { isActive: true } }, select: { pin: true, staffId: true, staff: { select: { nameBn: true, nameEn: true } } } }),
    sdb.staffAttendance.findMany({ where: { date }, select: { staffId: true, status: true } }),
    approvedLeaveDays(sdb, ymd, ymd),
    sdb.attendanceIdentity.findMany({ where: { student: { status: "ACTIVE", enrollments: { some: { status: "ACTIVE", session: { isCurrent: true } } } } }, select: { pin: true, student: { select: { nameBn: true, nameEn: true } } } }),
    sdb.attendance.findMany({ where: { date, inAt: { not: null } }, select: { status: true } }),
    sdb.attendanceDevice.findMany({ where: { isActive: true }, select: { id: true, name: true, lastSeenAt: true } }),
    sdb.attendancePunch.findMany({ where: { punchedAt: { gte: dhakaDayStart(ymd), lte: dhakaDayEnd(ymd) } }, orderBy: { punchedAt: "desc" }, take: 20, select: { id: true, pin: true, punchedAt: true, method: true, device: { select: { name: true } } } }),
  ]);
  const statusOf = new Map(staffRows.map((r) => [r.staffId, r.status]));
  const ids = staff.map((s) => s.staffId!);
  const count = (f: (id: number) => boolean) => ids.filter(f).length;
  const who = new Map<string, { nameBn: string | null; nameEn: string; staff: boolean }>([
    ...staff.map((s) => [String(s.pin), { nameBn: s.staff!.nameBn, nameEn: s.staff!.nameEn, staff: true }] as const),
    ...students.map((s) => [String(s.pin), { nameBn: s.student!.nameBn, nameEn: s.student!.nameEn, staff: false }] as const),
  ]);
  return {
    staff: {
      total: ids.length,
      present: count((id) => statusOf.get(id) === "PRESENT"),
      late: count((id) => statusOf.get(id) === "LATE"),
      absent: count((id) => statusOf.get(id) === "ABSENT"),
      leave: count((id) => statusOf.get(id) === "LEAVE" || (!statusOf.has(id) && leave.has(id))),
      notYet: count((id) => !statusOf.has(id) && !leave.has(id)),
    },
    students: { total: students.length, in: studentRows.length, late: studentRows.filter((r) => r.status === "LATE").length },
    devices: { total: devices.length, online: devices.filter((d) => d.lastSeenAt && now.getTime() - d.lastSeenAt.getTime() < ONLINE_MS).length, offline: devices.filter((d) => !d.lastSeenAt || now.getTime() - d.lastSeenAt.getTime() >= ONLINE_MS).map((d) => d.name) },
    punches: punches.map((p) => {
      const w = who.get(p.pin) ?? null;
      const allowed = w ? (w.staff ? settings.staffMethods : settings.studentMethods) : [];
      return { id: p.id, at: p.punchedAt, method: p.method, device: p.device.name, who: w, counted: !!w && p.method !== null && (allowed as string[]).includes(p.method) };
    }),
  };
}
export type LiveBoard = Awaited<ReturnType<typeof liveBoard>>;

export async function staffMonth(sdb: SchoolDb, ym: string, today: string) {
  const days = daysOfMonth(ym);
  const [m, rows, pins] = await Promise.all([
    staffAttendanceMonth(sdb, ym, today),
    sdb.staffAttendance.findMany({ where: { date: { gte: dateOnly(days[0]), lte: dateOnly(days.at(-1)!) } }, select: { staffId: true, lateMinutes: true, earlyMinutes: true, workedMinutes: true, halfDay: true } }),
    sdb.attendanceIdentity.findMany({ where: { staffId: { not: null } }, select: { staffId: true, pin: true } }),
  ]);
  const pinOf = new Map(pins.map((p) => [p.staffId!, p.pin]));
  return {
    lateToAbsent: m.lateToAbsent,
    staff: m.staff.map((s) => ({ id: s.id, nameBn: s.nameBn, nameEn: s.nameEn, designation: s.designation, pin: pinOf.get(s.id) ?? null, tally: s.tally, lateAbsent: s.lateAbsent, ...monthMinutes(rows.filter((r) => r.staffId === s.id)) })),
  };
}
export type StaffMonth = Awaited<ReturnType<typeof staffMonth>>;

export async function sectionDay(sdb: SchoolDb, sectionId: number, ymd: string) {
  const date = dateOnly(ymd);
  const rows = await sdb.enrollment.findMany({
    where: { sectionId, status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE" } },
    orderBy: [{ roll: "asc" }, { id: "asc" }],
    select: { id: true, roll: true, student: { select: { nameBn: true, nameEn: true, attendanceIdentity: { select: { pin: true } } } }, attendances: { where: { date }, select: { status: true, inAt: true, outAt: true, source: true } } },
  });
  return rows.map((r) => ({ enrollmentId: r.id, roll: r.roll, nameBn: r.student.nameBn, nameEn: r.student.nameEn, pin: r.student.attendanceIdentity?.pin ?? null, day: r.attendances[0] ?? null }));
}

/** A staff member's own month (newest first), for their profile page. */
export async function myStaffMonth(sdb: SchoolDb, staffId: number, ym: string) {
  const days = daysOfMonth(ym);
  const rows = await sdb.staffAttendance.findMany({
    where: { staffId, date: { gte: dateOnly(days[0]), lte: dateOnly(days.at(-1)!) } },
    orderBy: { date: "desc" },
    select: { date: true, status: true, inAt: true, outAt: true, lateMinutes: true, earlyMinutes: true, workedMinutes: true, halfDay: true, source: true },
  });
  return { days: rows.map((r) => ({ ...r, date: ymdOf(r.date) })), ...monthMinutes(rows) };
}
