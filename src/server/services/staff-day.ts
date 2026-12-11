// A staff member's day from the machines' punches (T23.5). Pure: no database.
//   - only punches by a way the school allows for staff count; the others are counted as rejected
//   - the first punch is the entry; the exit is the last punch at least `exitAfter` minutes after
//     it (so pressing twice at the door is one entry, not entry + exit)
//   - late: entry after shift start + grace → minutes from the shift start; late by more than
//     `halfDayAfter` (0 = never) = half a day
//   - early: exit before the shift end by more than `earlyLeave` minutes (0 = any time before)
//   - worked: exit − entry; no exit (yet) = not known
// Times are minutes of the Dhaka day; `dayStart` is that day's 00:00 in Dhaka.

export type DayPunch = { at: Date; method: string | null };
export type DayRules = { start: number; end: number; grace: number; halfDayAfter: number; earlyLeave: number; exitAfter: number; methods: readonly string[] };
export type StaffDay = {
  status: "PRESENT" | "LATE" | null; // null: no counted punch
  inAt: Date | null; outAt: Date | null;
  lateMinutes: number; earlyMinutes: number; workedMinutes: number | null; halfDay: boolean; rejected: number;
};

const MIN = 60_000;

export function staffDay(punches: readonly DayPunch[], dayStart: Date, r: DayRules): StaffDay {
  const ok = punches.filter((p) => p.method !== null && r.methods.includes(p.method)).map((p) => p.at).sort((a, b) => a.getTime() - b.getTime());
  const rejected = punches.length - ok.length;
  if (!ok.length) return { status: null, inAt: null, outAt: null, lateMinutes: 0, earlyMinutes: 0, workedMinutes: null, halfDay: false, rejected };
  const inAt = ok[0];
  const last = ok.at(-1)!;
  const outAt = last.getTime() - inAt.getTime() >= r.exitAfter * MIN ? last : null;
  const minute = (d: Date) => Math.floor((d.getTime() - dayStart.getTime()) / MIN);
  const inMin = minute(inAt);
  const lateMinutes = inMin > r.start + r.grace ? inMin - r.start : 0;
  const before = outAt ? r.end - minute(outAt) : 0;
  const earlyMinutes = before > r.earlyLeave ? before : 0;
  return {
    status: lateMinutes > 0 ? "LATE" : "PRESENT",
    inAt, outAt, lateMinutes, earlyMinutes,
    workedMinutes: outAt ? Math.round((outAt.getTime() - inAt.getTime()) / MIN) : null,
    halfDay: r.halfDayAfter > 0 && lateMinutes > r.halfDayAfter,
    rejected,
  };
}

/** "N late days = 1 absent" for a month: how many days are taken (N = 0: off). */
export const lateAbsentDays = (lateDays: number, n: number) => (n > 0 ? Math.floor(lateDays / n) : 0);
