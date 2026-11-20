// T10.2: the chosen children's last day to get admitted. Pure; dates are Dhaka "YYYY-MM-DD".
//   state     where a chosen child stands against their last day
//   reminder  which reminder SMS is due today: two days before, and on the last day
//   lapsed    who is past their day and not admitted (the office takes them off in one click)
import { addDays, isYmd } from "@/lib/dates";

export const REMIND_DAYS_BEFORE = 2;
/** A child called from the waiting list gets this many days, unless the office gives a date. */
export const CALLED_DAYS = 3;

export type DeadlineState = "none" | "open" | "soon" | "lastDay" | "over";

export function deadlineState(admitBy: string | null, today: string): DeadlineState {
  if (!admitBy) return "none";
  if (today > admitBy) return "over";
  if (today === admitBy) return "lastDay";
  return today >= addDays(admitBy, -REMIND_DAYS_BEFORE) ? "soon" : "open";
}

export function reminderDue(admitBy: string | null, today: string): "before" | "lastDay" | null {
  if (!admitBy) return null;
  if (today === admitBy) return "lastDay";
  if (today === addDays(admitBy, -REMIND_DAYS_BEFORE)) return "before";
  return null;
}

/** The chosen who are past their day and not yet admitted (one who paid the admission fee online, T10.3, never is). */
export function lapsed<T extends { status: string; admitBy: string | null; studentId: number | null; confirmedAt?: unknown }>(rows: readonly T[], today: string): T[] {
  return rows.filter((r) => r.status === "SELECTED" && r.studentId === null && !r.confirmedAt && deadlineState(r.admitBy, today) === "over");
}

/** A last day from a form: empty = none; a date today or later. */
export function parseAdmitBy(raw: string, today: string): { ok: true; value: string | null } | { ok: false; error: "date" | "past" } {
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  if (!isYmd(v)) return { ok: false, error: "date" };
  if (v < today) return { ok: false, error: "past" };
  return { ok: true, value: v };
}

/** The called child's last day: the one given, else CALLED_DAYS from today. */
export const calledAdmitBy = (given: string | null, today: string) => given ?? addDays(today, CALLED_DAYS);
