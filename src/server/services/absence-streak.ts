// Absent many days in a row (T5.8a, US-3.7 / 5.2). Pure: no database, so it has tests.
// A streak is counted in school days the section's attendance was taken: holidays and days
// nobody took attendance are simply not there, so they neither count nor break it.
//   ABSENT          counts
//   PRESENT / LATE  breaks it (the student came)
//   LEAVE           breaks it (absence with permission is not "gone missing")
// What happens to the daily absence SMS when today's mark makes a streak:
//   streak below the limit  → the normal daily SMS
//   streak = the limit      → one notice instead ("absent N days, please contact the school")
//   streak above the limit  → nothing: the guardian already knows, credits aren't wasted
import type { AttendanceStatus } from "@prisma/client";

export const STREAK_MIN = 3;
export const STREAK_MAX = 30;
export const DEFAULT_STREAK_DAYS = 7;

export type Mark = { date: string; status: AttendanceStatus };

/** Days absent in a row up to the newest mark, and the first day of it. `marks` newest first. */
export function absentStreak(marks: readonly Mark[]): { days: number; since: string | null } {
  let days = 0;
  let since: string | null = null;
  for (const m of marks) {
    if (m.status !== "ABSENT") break;
    days++;
    since = m.date;
  }
  return { days, since };
}

export type StreakSms = "daily" | "notice" | "none";
export function streakSms(days: number, limit: number): StreakSms {
  if (days < limit) return "daily";
  return days === limit ? "notice" : "none";
}

/** How many calendar days back to look so a streak of `limit` school days fits (holidays, weekends). */
export const lookbackDays = (limit: number) => limit * 2 + 21;
