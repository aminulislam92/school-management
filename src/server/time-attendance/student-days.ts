// Student attendance from the machines (T23.6). Through `sdb`.
//   - a student who punched (by a way the school allows for students) is PRESENT, or LATE after
//     their section's shift's late time; the first punch = in, the last at least
//     exitAfterMinutes later = out. Written as source MACHINE (takenBy: nobody)
//   - the teacher's sheet still decides: a day a teacher saved (MANUAL), approved leave and days
//     off are never touched; nobody is marked absent by the machines (the teacher does that)
//   - the guardian's SMS "reached school" / "left" (when the school switched them on): once a day
//     each, only for today and only for a punch of the last two hours (a machine that was offline
//     for hours doesn't wake parents up with old news)
import "server-only";
import { dateOnly, dhakaDayEnd, dhakaDayStart, isYmd } from "@/lib/dates";
import type { SchoolDb } from "@/server/db/school-db";
import { staffDay } from "@/server/services/staff-day";
import { offDays } from "@/server/school/off-days";
import { approvedStudentLeaveDays } from "@/server/attendance/student-leave";
import { punchSms, tryAutoSms, type SmsSchool } from "@/server/sms/auto";
import { minutesOf } from "./ta-rules";
import { taSettings } from "./ta-settings";

export type Arrival = { enrollmentId: number; at: Date };
export type StudentDays = { changed: number; arrived: Arrival[]; departed: Arrival[] };
const SMS_WINDOW_MS = 2 * 3_600_000;

/** One day from the punches. What changed, and who came / left (for the SMS). */
export async function computeStudentDays(sdb: SchoolDb, schoolId: number, ymd: string, today: string): Promise<StudentDays> {
  const none: StudentDays = { changed: 0, arrived: [], departed: [] };
  if (!isYmd(ymd) || ymd > today) return none;
  const [off, s] = await Promise.all([offDays(sdb, ymd, ymd), taSettings(sdb)]);
  if (off.has(ymd)) return none;
  const enrolled = await sdb.enrollment.findMany({
    where: { status: "ACTIVE", session: { isCurrent: true }, student: { status: "ACTIVE", attendanceIdentity: { isNot: null } } },
    select: { id: true, section: { select: { shift: true } }, student: { select: { attendanceIdentity: { select: { pin: true } } } } },
  });
  if (!enrolled.length) return none;
  const pinOf = new Map(enrolled.map((e) => [e.id, String(e.student.attendanceIdentity!.pin)]));
  const punches = await sdb.attendancePunch.findMany({
    where: { punchedAt: { gte: dhakaDayStart(ymd), lte: dhakaDayEnd(ymd) }, pin: { in: [...new Set(pinOf.values())] } },
    select: { pin: true, punchedAt: true, method: true },
  });
  if (!punches.length) return none;
  const byPin = new Map<string, { at: Date; method: string | null }[]>();
  for (const p of punches) byPin.set(p.pin, [...(byPin.get(p.pin) ?? []), { at: p.punchedAt, method: p.method }]);
  const punched = enrolled.filter((e) => byPin.has(pinOf.get(e.id)!));
  const date = dateOnly(ymd);
  const [rows, leave] = await Promise.all([
    sdb.attendance.findMany({ where: { date, enrollmentId: { in: punched.map((e) => e.id) } }, select: { id: true, enrollmentId: true, status: true, source: true, inAt: true, outAt: true } }),
    approvedStudentLeaveDays(sdb, punched.map((e) => e.id), ymd, ymd),
  ]);
  const rowOf = new Map(rows.map((r) => [r.enrollmentId, r]));
  const out: StudentDays = { changed: 0, arrived: [], departed: [] };
  for (const e of punched) {
    const late = e.section.shift === "DAY" ? s.studentDayLate : s.studentMorningLate;
    const d = staffDay(byPin.get(pinOf.get(e.id)!)!, dhakaDayStart(ymd), { start: minutesOf(late), end: 24 * 60, grace: 0, halfDayAfter: 0, earlyLeave: 24 * 60, exitAfter: s.exitAfterMinutes, methods: s.studentMethods });
    if (!d.status || !d.inAt) continue; // only punches by a way not allowed
    out.arrived.push({ enrollmentId: e.id, at: d.inAt });
    if (d.outAt) out.departed.push({ enrollmentId: e.id, at: d.outAt });
    const row = rowOf.get(e.id);
    if (row?.source === "MANUAL" || row?.status === "LEAVE" || leave.has(e.id)) continue;
    if (row && row.status === d.status && row.inAt?.getTime() === d.inAt.getTime() && (row.outAt?.getTime() ?? null) === (d.outAt?.getTime() ?? null)) continue;
    const want = { status: d.status, inAt: d.inAt, outAt: d.outAt, source: "MACHINE" as const, takenById: null };
    await sdb.attendance.upsert({ where: { enrollmentId_date: { enrollmentId: e.id, date } }, create: { schoolId, enrollmentId: e.id, date, ...want }, update: want });
    out.changed++;
  }
  return out;
}

/** Today's "reached school" / "left" SMS, as the school set them (never undoes the attendance). */
export async function punchSmsNow(sdb: SchoolDb, school: SmsSchool, ymd: string, days: StudentDays, now: Date) {
  const s = await taSettings(sdb);
  const recent = (list: Arrival[]) => list.filter((x) => now.getTime() - x.at.getTime() <= SMS_WINDOW_MS && x.at.getTime() <= now.getTime() + 60_000);
  const sent = { arrived: 0, departed: 0 };
  if (s.smsArrival) {
    const r = await tryAutoSms(() => punchSms(sdb, school, "ARRIVED", ymd, recent(days.arrived)));
    if (r.status === "queued") sent.arrived = r.queued;
  }
  if (s.smsDeparture) {
    const r = await tryAutoSms(() => punchSms(sdb, school, "DEPARTED", ymd, recent(days.departed)));
    if (r.status === "queued") sent.departed = r.queued;
  }
  return sent;
}
