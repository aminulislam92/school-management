// The demo reset's schedule (T22.6), no database: the form, the next time, the backup hour. Dhaka
// has no daylight saving (UTC+6 all year). A time is "HH:MM" in Dhaka time. Every 6 or 12 hours
// counts from the chosen time (03:30 every 12 hours = 03:30 and 15:30). No reset may fall in the
// hour of the nightly backup (02:00–02:59, docs/deploy.md).
import { DEMO_STEPS, type DemoStep } from "./demo-steps";

export const MODES = ["DAILY", "EVERY_HOURS", "WEEKLY"] as const;
export type Mode = (typeof MODES)[number];
export const EVERY_HOURS = [6, 12] as const;
export const DEFAULT_SCHEDULE = { isOn: true, mode: "DAILY" as Mode, time: "03:30", everyHours: 12, weekday: 5, steps: null as DemoStep[] | null };
export const WARN_MINUTES = 10;
const BACKUP = { from: 120, to: 180 }; // minutes of the day: 02:00 to 03:00
const DHAKA = 6 * 3600_000;
const DAY = 86_400_000;

export type Schedule = { mode: Mode; time: string; everyHours: number; weekday: number };
export type ScheduleInput = Schedule & { isOn: boolean; steps: DemoStep[] | null };

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The minutes of the day a reset starts on (one; or every N hours from the time). */
export function startMinutes(s: Schedule): number[] {
  const t = minutesOf(s.time);
  if (s.mode !== "EVERY_HOURS") return [t];
  return Array.from({ length: 24 / s.everyHours }, (_, k) => (t + k * s.everyHours * 60) % 1440).sort((a, b) => a - b);
}

export const hitsBackup = (s: Schedule) => startMinutes(s).some((m) => m >= BACKUP.from && m < BACKUP.to);

/** The first start strictly after `after` (a schedule off by a day or a week is found too). */
export function nextRun(s: Schedule, after: Date): Date {
  const local = new Date(after.getTime() + DHAKA);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - DHAKA; // Dhaka's midnight, in UTC
  for (let d = 0; d <= 8; d++) {
    const dayStart = midnight + d * DAY;
    if (s.mode === "WEEKLY" && new Date(dayStart + DHAKA).getUTCDay() !== s.weekday) continue;
    for (const m of startMinutes(s)) {
      const at = new Date(dayStart + m * 60_000);
      if (at > after) return at;
    }
  }
  throw new Error("demo schedule: no next time"); // can't happen with a valid schedule
}

/** Minutes until the next reset when it is at most WARN_MINUTES away (the banner); else null. */
export function minutesLeft(nextRunAt: Date | null, now: Date): number | null {
  if (!nextRunAt) return null;
  const ms = nextRunAt.getTime() - now.getTime();
  return ms > 0 && ms <= WARN_MINUTES * 60_000 ? Math.ceil(ms / 60_000) : null;
}

export type ScheduleValues = { isOn: string; mode: string; time: string; everyHours: string; weekday: string; steps: string[] };

/** The form, every problem at once (field → message key). Steps: none ticked = refused; all ticked = null (all, new ones too). */
export function parseScheduleForm(v: ScheduleValues): { ok: true; data: ScheduleInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const mode = (MODES as readonly string[]).includes(v.mode) ? (v.mode as Mode) : null;
  if (!mode) errors.mode = "mode";
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time) ? v.time : null;
  if (!time) errors.time = "time";
  const everyHours = Number(v.everyHours);
  if (mode === "EVERY_HOURS" && !(EVERY_HOURS as readonly number[]).includes(everyHours)) errors.everyHours = "everyHours";
  const weekday = Number(v.weekday);
  if (mode === "WEEKLY" && !(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)) errors.weekday = "weekday";
  const steps = DEMO_STEPS.filter((s) => v.steps.includes(s));
  if (!steps.length) errors.steps = "steps";
  const s: Schedule = { mode: mode ?? "DAILY", time: time ?? "00:00", everyHours: (EVERY_HOURS as readonly number[]).includes(everyHours) ? everyHours : 12, weekday: Number.isInteger(weekday) && weekday >= 0 && weekday <= 6 ? weekday : 5 };
  if (time && mode && !errors.everyHours && hitsBackup(s)) errors.time = "backup";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { ...s, isOn: v.isOn === "on", steps: steps.length === DEMO_STEPS.length ? null : steps } };
}
