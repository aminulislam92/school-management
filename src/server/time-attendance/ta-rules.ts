// Time attendance's rules (T23.1), no database: the ways to punch, the defaults, and the settings
// form. Times are Dhaka time "HH:MM". Used by the settings page now and by the day's sums (T23.4)
// and the machines (T23.2–3) later.

/** How a ZKTeco machine checked the person (its "verify type"), as we keep it. */
export const METHODS = ["FINGER", "FACE", "CARD", "PALM", "PASSWORD"] as const;
export type Method = (typeof METHODS)[number];
export const DEFAULT_STAFF_METHODS: readonly Method[] = ["FINGER", "FACE"];
export const DEFAULT_STUDENT_METHODS: readonly Method[] = ["FACE", "CARD"]; // always in METHODS order

/** A stored list (unknown kept out); null or empty = the defaults. */
export function methodsOf(v: unknown, fallback: readonly Method[]): Method[] {
  const list = Array.isArray(v) ? METHODS.filter((m) => v.includes(m)) : [];
  return list.length ? list : [...fallback];
}

export const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export type TaSettings = {
  morningStart: string; morningEnd: string; dayStart: string; dayEnd: string;
  graceMinutes: number; halfDayAfterMinutes: number; earlyLeaveMinutes: number; lateToAbsent: number; exitAfterMinutes: number;
  studentMorningLate: string; studentDayLate: string;
  staffMethods: Method[]; studentMethods: Method[]; smsArrival: boolean; smsDeparture: boolean; bioSync: boolean;
};

export const DEFAULT_TA: TaSettings = {
  morningStart: "08:00", morningEnd: "13:00", dayStart: "12:30", dayEnd: "17:30",
  graceMinutes: 10, halfDayAfterMinutes: 0, earlyLeaveMinutes: 0, lateToAbsent: 0, exitAfterMinutes: 30,
  studentMorningLate: "08:15", studentDayLate: "12:45",
  staffMethods: [...DEFAULT_STAFF_METHODS], studentMethods: [...DEFAULT_STUDENT_METHODS], smsArrival: false, smsDeparture: false, bioSync: true,
};

export const TA_TIMES = ["morningStart", "morningEnd", "dayStart", "dayEnd", "studentMorningLate", "studentDayLate"] as const;
export const TA_NUMBERS = { graceMinutes: [0, 120], halfDayAfterMinutes: [0, 600], earlyLeaveMinutes: [0, 240], lateToAbsent: [0, 31], exitAfterMinutes: [5, 600] } as const;
export type TaValues = Record<(typeof TA_TIMES)[number] | keyof typeof TA_NUMBERS, string> & { staffMethods: string[]; studentMethods: string[]; smsArrival: string; smsDeparture: string; bioSync: string };

/** The settings form, every problem at once (field → message key). */
export function parseTaForm(v: TaValues): { ok: true; data: TaSettings } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  for (const k of TA_TIMES) if (!isTime(v[k])) errors[k] = "time";
  const nums = {} as Record<keyof typeof TA_NUMBERS, number>;
  for (const [k, [lo, hi]] of Object.entries(TA_NUMBERS) as [keyof typeof TA_NUMBERS, readonly [number, number]][]) {
    const n = Number(v[k]);
    if (v[k].trim() === "" || !Number.isInteger(n) || n < lo || n > hi) errors[k] = "range";
    nums[k] = n;
  }
  for (const [a, b] of [["morningStart", "morningEnd"], ["dayStart", "dayEnd"]] as const) {
    if (!errors[a] && !errors[b] && minutesOf(v[b]) <= minutesOf(v[a])) errors[b] = "endBeforeStart";
  }
  const staffMethods = METHODS.filter((m) => v.staffMethods.includes(m));
  const studentMethods = METHODS.filter((m) => v.studentMethods.includes(m));
  if (!staffMethods.length) errors.staffMethods = "methods";
  if (!studentMethods.length) errors.studentMethods = "methods";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      morningStart: v.morningStart, morningEnd: v.morningEnd, dayStart: v.dayStart, dayEnd: v.dayEnd,
      studentMorningLate: v.studentMorningLate, studentDayLate: v.studentDayLate, ...nums,
      staffMethods, studentMethods, smsArrival: v.smsArrival === "on", smsDeparture: v.smsDeparture === "on", bioSync: v.bioSync === "on",
    },
  };
}
