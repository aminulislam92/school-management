// What the pages read about the demo reset's schedule (T22.6): the demo school's banner (the last
// 10 minutes, or "running now") and the super admin's bell (failed, not seen yet). Small on purpose:
// every page of a demo school reads it, so it doesn't load the reset itself.
import "server-only";
import { db } from "@/lib/db";
import { minutesLeft } from "./demo-schedule-rules";

/** A run that has had a school this long is taken as stuck (the scheduler may take it again). */
export const STUCK_MS = 60 * 60_000;

/** The banner: minutes until this school's reset (the last 10), or "now" while it runs; null otherwise. */
export async function resetSoon(schoolId: number, now = new Date()): Promise<{ minutes: number } | { running: true } | null> {
  const s = await db.demoSchedule.findUnique({ where: { schoolId }, select: { isOn: true, nextRunAt: true, runningSince: true } });
  if (!s?.isOn) return null;
  if (s.runningSince && now.getTime() - s.runningSince.getTime() < STUCK_MS) return { running: true };
  const m = minutesLeft(s.nextRunAt, now);
  return m === null ? null : { minutes: m };
}

/** The super admin's bell: demo resets that failed and weren't seen yet. */
export async function failedDemoResets() {
  const rows = await db.demoSchedule.findMany({ where: { lastOk: false }, select: { schoolId: true, lastRunAt: true, alertSeenAt: true, lastNote: true, school: { select: { nameBn: true, code: true } } } });
  return rows.filter((r) => r.lastRunAt && (!r.alertSeenAt || r.alertSeenAt < r.lastRunAt));
}
