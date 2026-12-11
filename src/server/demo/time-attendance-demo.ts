// Development / demo school only (T23.9): made-up time attendance, so the pages have something to
// show without a real ZKTeco machine. Through the real rules: everyone gets a PIN (ensureIdentities),
// two machines (the gate for everyone, online; the office for staff, silent for two hours), most
// people enrolled (finger, face or a card; a few left "not enrolled"), the last 10 school days of
// punches — staff mostly on time, some late, a few missing; students by card or face, some late —
// plus a punch by an unknown PIN and one by a way staff may not use; then the days counted
// (computeStaffDays / computeStudentDays). The punches are the same every time (a fixed made-up
// "random"), so running it again adds nothing. No SMS (a demo school never sends).
import { addDays, dhakaDayStart, toDhakaYmd } from "@/lib/dates";
import { forSchool } from "@/server/db/school-db";
import { offDays } from "@/server/school/off-days";
import { ensureIdentities } from "@/server/time-attendance/people";
import { minutesOf } from "@/server/time-attendance/ta-rules";
import { taSettings } from "@/server/time-attendance/ta-settings";
import { computeStaffDays } from "@/server/time-attendance/staff-days";
import { computeStudentDays } from "@/server/time-attendance/student-days";

const DAYS = 10;

/** The same "random" number in [0, 1) for the same inputs (mulberry32). */
export function fixedRandom(...seed: number[]): number {
  let a = seed.reduce((h, n) => Math.imul(h ^ n, 2654435761) >>> 0, 1779033703);
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export async function fillTimeAttendanceDemo(schoolId: number, now: Date) {
  const sdb = forSchool(schoolId);
  const today = toDhakaYmd(now);
  const out = { pins: 0, devices: 0, enrolled: 0, punches: 0, staffDays: 0, studentDays: 0 };
  out.pins = await ensureIdentities(sdb, schoolId);

  if (!(await sdb.timeAttendanceSetting.findFirst({ select: { id: true } }))) {
    await sdb.timeAttendanceSetting.create({ data: { schoolId, smsArrival: true, smsDeparture: true, lateToAbsent: 3 } });
  }
  const s = await taSettings(sdb);

  // two machines (serials are platform-wide, so the school's id is in them)
  const machines = [
    { serial: `DEMO${schoolId}GATE`, name: "প্রধান ফটক", audience: "ALL" as const, lastSeenAt: now },
    { serial: `DEMO${schoolId}OFFICE`, name: "অফিস", audience: "STAFF" as const, lastSeenAt: new Date(now.getTime() - 2 * 3_600_000) },
  ];
  const ids: number[] = [];
  for (const m of machines) {
    const had = await sdb.attendanceDevice.findFirst({ where: { serial: m.serial }, select: { id: true } });
    if (had) {
      ids.push(had.id);
      continue;
    }
    ids.push((await sdb.attendanceDevice.create({ data: { schoolId, ...m, info: "ZKTeco (demo)" } })).id);
    out.devices++;
  }
  const [gate, office] = ids;

  // enrolment: most people have something; every 7th is left "not enrolled"
  const people = await sdb.attendanceIdentity.findMany({
    select: { id: true, pin: true, cardNo: true, hasFinger: true, hasFace: true, staff: { select: { isActive: true, dutyShift: true } }, student: { select: { status: true, enrollments: { where: { status: "ACTIVE", session: { isCurrent: true } }, select: { section: { select: { shift: true } } }, take: 1 } } } },
  });
  for (const p of people) {
    if (p.pin % 7 === 0 || p.hasFinger || p.hasFace || p.cardNo) continue;
    await sdb.attendanceIdentity.updateMany({ where: { id: p.id }, data: p.staff ? { hasFinger: true, hasFace: p.pin % 2 === 0 } : { hasFace: p.pin % 3 === 0, cardNo: p.pin % 3 === 0 ? null : `${9000000000 + p.pin}` } });
    out.enrolled++;
  }

  // the last school days' punches
  const from = addDays(today, -(DAYS + 6));
  const off = await offDays(sdb, from, today);
  const days: string[] = [];
  for (let d = today; d >= from && days.length < DAYS; d = addDays(d, -1)) if (!off.has(d)) days.push(d);
  const rows: { schoolId: number; deviceId: number; pin: string; punchedAt: Date; verify: number; method: string }[] = [];
  const add = (deviceId: number, pin: number, day: string, minute: number, method: "FINGER" | "FACE" | "CARD") => {
    const at = new Date(dhakaDayStart(day).getTime() + minute * 60_000);
    if (at <= now) rows.push({ schoolId, deviceId, pin: String(pin), punchedAt: at, verify: { FINGER: 1, FACE: 15, CARD: 4 }[method], method });
  };
  for (const [n, day] of days.entries()) {
    for (const p of people) {
      if (p.pin % 7 === 0) continue; // not enrolled: no punches
      const r = (k: number) => fixedRandom(p.pin, n, k);
      if (p.staff?.isActive) {
        if (r(1) < 0.08) continue; // absent
        const start = minutesOf(p.staff.dutyShift === "DAY" ? s.dayStart : s.morningStart);
        const end = minutesOf(p.staff.dutyShift === "DAY" ? s.dayEnd : s.morningEnd);
        const inMin = start - 20 + Math.floor(r(2) * (r(3) < 0.15 ? 70 : 30)); // some late
        const method = p.pin % 2 === 0 ? "FACE" : "FINGER";
        const device = r(4) < 0.5 ? gate : office;
        add(device, p.pin, day, inMin, method);
        if (r(5) < 0.2) add(device, p.pin, day, inMin + 1, method); // pressed twice
        add(device, p.pin, day, end - 15 + Math.floor(r(6) * 40), method);
      } else if (p.student?.status === "ACTIVE" && p.student.enrollments.length) {
        if (r(1) < 0.1) continue;
        const late = minutesOf(p.student.enrollments[0].section.shift === "DAY" ? s.studentDayLate : s.studentMorningLate);
        const method = p.cardNo ? "CARD" : "FACE";
        add(gate, p.pin, day, late - 35 + Math.floor(r(2) * (r(3) < 0.12 ? 60 : 33)), method);
        add(gate, p.pin, day, late + 300 + Math.floor(r(4) * 30), method);
      }
    }
    // a PIN nobody has, and a staff card (staff may only use finger or face)
    add(gate, 99999, day, 8 * 60 + 3, "FINGER");
    const staffPin = people.find((p) => p.staff?.isActive && p.pin % 7 !== 0)?.pin;
    if (staffPin && n === 0) add(office, staffPin, day, 7 * 60, "CARD");
  }
  for (let i = 0; i < rows.length; i += 1000) out.punches += (await sdb.attendancePunch.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true })).count;

  // the days, as the 5-minute job counts them
  for (const day of days) {
    out.staffDays += await computeStaffDays(sdb, schoolId, day, today);
    out.studentDays += (await computeStudentDays(sdb, schoolId, day, today)).changed;
  }
  return out;
}
