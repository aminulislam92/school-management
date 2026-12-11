// When time attendance tells the admins (T23.8). Pure: no database. Times are Dhaka.
//   - staff not in yet: once a shift's start + grace + 30 minutes has passed
//   - a machine offline: seen today, not for 30 minutes, during the school's day (07:00–17:59) —
//     a machine switched off at night or on a day off is not news
//   - last month's late summary: on the 1st–3rd of a month, about the month before

export const MISSING_AFTER_MINUTES = 30;
export const OFFLINE_AFTER_MS = 30 * 60_000;
const DHAKA_MS = 6 * 3_600_000;
const dhakaMinute = (d: Date) => { const l = new Date(d.getTime() + DHAKA_MS); return l.getUTCHours() * 60 + l.getUTCMinutes(); };
const dhakaYmd = (d: Date) => new Date(d.getTime() + DHAKA_MS).toISOString().slice(0, 10);

/** Is it time to tell about staff of a shift starting at `start` (minutes) who aren't in? */
export const missingDue = (now: Date, start: number, grace: number) => dhakaMinute(now) >= start + grace + MISSING_AFTER_MINUTES;

/** Is this machine's silence worth telling? */
export function offlineDue(lastSeenAt: Date | null, now: Date): boolean {
  if (!lastSeenAt || dhakaYmd(lastSeenAt) !== dhakaYmd(now)) return false;
  const m = dhakaMinute(now);
  return now.getTime() - lastSeenAt.getTime() >= OFFLINE_AFTER_MS && m >= 7 * 60 && m < 18 * 60;
}

/** The month to sum up today ("2026-11" on 1–3 December), or null. */
export function lateSummaryMonth(today: string): string | null {
  const [y, m, d] = today.split("-").map(Number);
  if (d > 3) return null;
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
