// Staff days from the machines (T23.5; the rules: src/server/services/staff-day.ts). Through `sdb`.
//   - written as source MACHINE; a day a person marked or corrected (MANUAL) is never touched,
//     nor a day of approved leave, a weekly day off or a holiday
//   - no counted punch: ABSENT, but only once the day is over and only if the machines worked
//     that day (somebody's punch counted) — a machine that was off doesn't make everyone absent
//   - a correction keeps its reason and goes to the audit log; "back to the machine" undoes it
import "server-only";
import type { AttendanceStatus, Shift } from "@prisma/client";
import { addDays, dateOnly, dhakaDayEnd, dhakaDayStart, isYmd, toDhakaYmd } from "@/lib/dates";
import { audit } from "@/server/audit";
import type { SchoolDb } from "@/server/db/school-db";
import { isAttendanceStatus } from "@/server/services/attendance";
import { staffDay, type DayRules, type StaffDay } from "@/server/services/staff-day";
import { offDays } from "@/server/school/off-days";
import { approvedLeaveDays } from "@/server/staff/leave";
import { minutesOf, type TaSettings } from "./ta-rules";
import { taSettings } from "./ta-settings";

export function rulesFor(s: TaSettings, shift: Shift, methods: readonly string[] = s.staffMethods): DayRules {
  const [start, end] = shift === "DAY" ? [s.dayStart, s.dayEnd] : [s.morningStart, s.morningEnd];
  return { start: minutesOf(start), end: minutesOf(end), grace: s.graceMinutes, halfDayAfter: s.halfDayAfterMinutes, earlyLeave: s.earlyLeaveMinutes, exitAfter: s.exitAfterMinutes, methods };
}

const dayFields = (d: StaffDay | null, status: AttendanceStatus) => ({
  status, inAt: d?.inAt ?? null, outAt: d?.outAt ?? null, lateMinutes: d?.lateMinutes ?? 0, earlyMinutes: d?.earlyMinutes ?? 0,
  workedMinutes: d?.workedMinutes ?? null, halfDay: d?.halfDay ?? false, rejected: d?.rejected ?? 0,
});
type Fields = ReturnType<typeof dayFields>;
const same = (a: Fields, b: Fields) => (Object.keys(a) as (keyof Fields)[]).every((k) => String(a[k] instanceof Date ? (a[k] as Date).getTime() : a[k]) === String(b[k] instanceof Date ? (b[k] as Date).getTime() : b[k]));

/** One day (Dhaka "YYYY-MM-DD") from the punches; `only`: just these staff. How many rows changed. */
export async function computeStaffDays(sdb: SchoolDb, schoolId: number, ymd: string, today: string, only?: number[]): Promise<number> {
  if (!isYmd(ymd) || ymd > today) return 0;
  const date = dateOnly(ymd);
  const [off, settings, people, leave, rows] = await Promise.all([
    offDays(sdb, ymd, ymd),
    taSettings(sdb),
    sdb.attendanceIdentity.findMany({
      where: { staff: { isActive: true, OR: [{ joiningDate: null }, { joiningDate: { lte: date } }] }, ...(only ? { staffId: { in: only } } : {}) },
      select: { pin: true, staff: { select: { id: true, dutyShift: true } } },
    }),
    approvedLeaveDays(sdb, ymd, ymd),
    sdb.staffAttendance.findMany({ where: { date, ...(only ? { staffId: { in: only } } : {}) } }),
  ]);
  if (off.has(ymd) || !people.length) return 0;
  const punches = await sdb.attendancePunch.findMany({
    where: { punchedAt: { gte: dhakaDayStart(ymd), lte: dhakaDayEnd(ymd) }, pin: { in: people.map((p) => String(p.pin)) } },
    select: { pin: true, punchedAt: true, method: true },
  });
  const byPin = new Map<string, { at: Date; method: string | null }[]>();
  for (const p of punches) byPin.set(p.pin, [...(byPin.get(p.pin) ?? []), { at: p.punchedAt, method: p.method }]);
  const rowOf = new Map(rows.map((r) => [r.staffId, r]));
  const days = people.map((p) => ({ staffId: p.staff!.id, d: staffDay(byPin.get(String(p.pin)) ?? [], dhakaDayStart(ymd), rulesFor(settings, p.staff!.dutyShift)) }));
  // did the machines work that day? (asked of the whole school, even when only some are recomputed)
  const worked = days.some((x) => x.d.status) || (only !== undefined && (await sdb.staffAttendance.count({ where: { date, source: "MACHINE", status: { in: ["PRESENT", "LATE"] } } })) > 0);

  let changed = 0;
  for (const { staffId, d } of days) {
    const row = rowOf.get(staffId);
    if (row?.source === "MANUAL" || row?.status === "LEAVE" || leave.has(staffId)) continue;
    const status: AttendanceStatus | null = d.status ?? (ymd < today && worked ? "ABSENT" : null);
    if (!status) {
      if (row) { await sdb.staffAttendance.deleteMany({ where: { id: row.id } }); changed++; } // nothing to say (yet)
      continue;
    }
    const want = dayFields(d, status);
    if (row && same(want, dayFields(row as unknown as StaffDay, row.status))) continue;
    await sdb.staffAttendance.upsert({ where: { staffId_date: { staffId, date } }, create: { schoolId, staffId, date, source: "MACHINE", ...want }, update: { source: "MACHINE", ...want } });
    changed++;
  }
  return changed;
}

/** The days the scheduler looks at: today, yesterday, and any day a late upload brought punches for (up to 31 days back). */
export async function daysToCompute(sdb: SchoolDb, now: Date): Promise<string[]> {
  const today = toDhakaYmd(now);
  const oldest = addDays(today, -31);
  const fresh = await sdb.attendancePunch.findMany({ where: { createdAt: { gte: new Date(now.getTime() - 15 * 60_000) }, punchedAt: { gte: dhakaDayStart(oldest) } }, select: { punchedAt: true } });
  return [...new Set([today, addDays(today, -1), ...fresh.map((p) => toDhakaYmd(p.punchedAt))])].filter((d) => d <= today).sort();
}

/** The day board (/admin/time-attendance/staff): every staff member with a PIN and their day. */
export async function staffDayBoard(sdb: SchoolDb, ymd: string) {
  const date = dateOnly(ymd);
  const [off, people, rows, leave] = await Promise.all([
    offDays(sdb, ymd, ymd),
    sdb.staff.findMany({
      where: { OR: [{ isActive: true, OR: [{ joiningDate: null }, { joiningDate: { lte: date } }] }, { attendances: { some: { date } } }] },
      orderBy: [{ nameEn: "asc" }],
      select: { id: true, nameBn: true, nameEn: true, designation: true, dutyShift: true, attendanceIdentity: { select: { pin: true } } },
    }),
    sdb.staffAttendance.findMany({ where: { date } }),
    approvedLeaveDays(sdb, ymd, ymd),
  ]);
  const rowOf = new Map(rows.map((r) => [r.staffId, r]));
  return { off: off.get(ymd) ?? null, staff: people.map((p) => ({ ...p, pin: p.attendanceIdentity?.pin ?? null, day: rowOf.get(p.id) ?? null, onLeave: leave.has(p.id) })) };
}
export type StaffDayBoard = Awaited<ReturnType<typeof staffDayBoard>>;

export type CorrectionInput = { staffId: number; date: string; status: string; inTime: string; outTime: string; reason: string };
export type CorrectionResult = { ok: true } | { ok: false; errors: Record<string, string> };
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const hhmm = (d: Date | null) => (d ? new Date(d.getTime() + 6 * 3_600_000).toISOString().slice(11, 16) : "");
const shownDay = (r: { status: string; inAt: Date | null; outAt: Date | null; note: string | null; source: string } | null) =>
  r ? { status: r.status, in: hhmm(r.inAt), out: hhmm(r.outAt), source: r.source, reason: r.note ?? "" } : { status: "", in: "", out: "", source: "", reason: "" };

/** A person sets the day (status, and for a present/late day the in/out times), with a reason. */
export async function correctStaffDay(sdb: SchoolDb, schoolId: number, input: CorrectionInput, actorId: number, today: string): Promise<CorrectionResult> {
  const errors: Record<string, string> = {};
  const reason = input.reason.trim();
  if (!isYmd(input.date) || input.date > today) errors.date = "date";
  if (!isAttendanceStatus(input.status)) errors.status = "status";
  const attended = input.status === "PRESENT" || input.status === "LATE";
  if (attended && !isTime(input.inTime)) errors.inTime = "time";
  if (attended && input.outTime && (!isTime(input.outTime) || (isTime(input.inTime) && minutesOf(input.outTime) <= minutesOf(input.inTime)))) errors.outTime = "outTime";
  if (reason.length < 3 || reason.length > 200) errors.reason = "reason";
  if (Object.keys(errors).length) return { ok: false, errors };
  const staff = await sdb.staff.findFirst({ where: { id: input.staffId }, select: { id: true, nameEn: true, dutyShift: true } });
  if (!staff) return { ok: false, errors: { staffId: "staff" } };
  if ((await offDays(sdb, input.date, input.date)).has(input.date)) return { ok: false, errors: { date: "offDay" } };

  const date = dateOnly(input.date);
  const at = (t: string) => new Date(dhakaDayStart(input.date).getTime() + minutesOf(t) * 60_000);
  // the minutes as the machines would have counted them, from the given times (any way allowed)
  const d = attended ? staffDay([{ at: at(input.inTime), method: "X" }, ...(input.outTime ? [{ at: at(input.outTime), method: "X" }] : [])], dhakaDayStart(input.date), { ...rulesFor(await taSettings(sdb), staff.dutyShift, ["X"]), exitAfter: 0 }) : null;
  if (d && !input.outTime) Object.assign(d, { outAt: null, workedMinutes: null, earlyMinutes: 0 });
  const want = { ...dayFields(d, input.status as AttendanceStatus), rejected: 0 };
  await sdb.$transaction(async (tx) => {
    const before = await tx.staffAttendance.findFirst({ where: { staffId: staff.id, date } });
    const row = await tx.staffAttendance.upsert({
      where: { staffId_date: { staffId: staff.id, date } },
      create: { schoolId, staffId: staff.id, date, source: "MANUAL", note: reason, ...want },
      update: { source: "MANUAL", note: reason, ...want, rejected: before?.rejected ?? 0 },
    });
    await audit(tx, { schoolId, userId: actorId, action: before ? "UPDATE" : "CREATE", entity: "StaffAttendance", entityId: `${input.date} ${staff.nameEn} #${staff.id}`, before: shownDay(before), after: shownDay(row) });
  });
  return { ok: true };
}

/** Undo a correction: the day goes back to what the punches say. */
export async function backToMachine(sdb: SchoolDb, schoolId: number, staffId: number, ymd: string, actorId: number, today: string): Promise<boolean> {
  if (!isYmd(ymd) || ymd > today) return false;
  const date = dateOnly(ymd);
  const [staff, before] = await Promise.all([
    sdb.staff.findFirst({ where: { id: staffId }, select: { id: true, nameEn: true } }),
    sdb.staffAttendance.findFirst({ where: { staffId, date, source: "MANUAL" } }),
  ]);
  if (!staff || !before) return false;
  await sdb.staffAttendance.deleteMany({ where: { id: before.id } });
  await computeStaffDays(sdb, schoolId, ymd, today, [staffId]);
  const after = await sdb.staffAttendance.findFirst({ where: { staffId, date } });
  await audit(sdb, { schoolId, userId: actorId, action: "UPDATE", entity: "StaffAttendance", entityId: `${ymd} ${staff.nameEn} #${staff.id}`, before: shownDay(before), after: shownDay(after) });
  return true;
}

