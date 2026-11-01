// Attendance rules shared by staff attendance (US-4.2) and, later, student attendance (US-5.x).
// Pure functions: no database, so they are easy to test.
import type { AttendanceStatus } from "@prisma/client";
import { isYmd } from "@/lib/dates";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "LEAVE"] as const satisfies readonly AttendanceStatus[];

export const isAttendanceStatus = (v: unknown): v is AttendanceStatus => (ATTENDANCE_STATUSES as readonly unknown[]).includes(v);

export type Tally = { present: number; late: number; absent: number; leave: number; marked: number; rate: number | null };

/**
 * Count one person's days. Late still counts as attended; leave (approved) is left out of
 * the rate, so it neither helps nor hurts. Rate = attended / (attended + absent), in whole %.
 */
export function tally(statuses: readonly (AttendanceStatus | null | undefined)[]): Tally {
  const t = { present: 0, late: 0, absent: 0, leave: 0 };
  for (const s of statuses) {
    if (s === "PRESENT") t.present++;
    else if (s === "LATE") t.late++;
    else if (s === "ABSENT") t.absent++;
    else if (s === "LEAVE") t.leave++;
  }
  const counted = t.present + t.late + t.absent;
  return { ...t, marked: counted + t.leave, rate: counted ? Math.round(((t.present + t.late) * 100) / counted) : null };
}

/** "2026-11" → true. */
export const isYm = (s: string) => /^\d{4}-\d{2}$/.test(s) && isYmd(`${s}-01`);

/** Every day of a month: "2026-02" → ["2026-02-01", ..., "2026-02-28"]. */
export function daysOfMonth(ym: string): string[] {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
}

/** "2026-01" + (-1) → "2025-12". */
export function addMonthsYm(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
