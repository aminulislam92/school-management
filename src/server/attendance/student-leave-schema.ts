// Student leave rules (T8.6). No database access, so the forms can import it; tested.
// Counting, overlap and cancelling are the same as staff leave (staff/leave-schema.ts):
//   days      school days between from and to (weekly days off and holidays left out)
//   overlap   one student can't have two waiting/approved requests on the same day
//   cancel    the guardian, while it waits or before an approved leave starts
// Different from staff:
//   no kinds and no yearly limit — just the reason (the month report shows the leave days)
//   at most STUDENT_LEAVE_MAX_SPAN days in one request, STUDENT_LEAVE_PAST_DAYS back for a
//   guardian (older ones: the office writes it), STUDENT_LEAVE_AHEAD_DAYS ahead
//   inside the student's session (checked by the server, which knows the session's dates)
import { addDays, isYmd } from "@/lib/dates";
import { daysFrom } from "@/server/services/school-days";
import { REASON_MAX, REASON_MIN } from "@/server/staff/leave-schema";

export { canCancel, cleanLeaveNote, holdsDays, leaveDays, NOTE_MAX, rangesOverlap, REASON_MAX } from "@/server/staff/leave-schema";

export const STUDENT_LEAVE_MAX_SPAN = 30;
export const STUDENT_LEAVE_PAST_DAYS = 7;
export const STUDENT_LEAVE_AHEAD_DAYS = 90;

export type StudentLeaveInput = { from: string; to: string; reason: string };
export const STUDENT_LEAVE_FIELDS = ["from", "to", "reason"] as const;

/** The form. `onBehalf` = staff writing it for a guardian (no limit on how far back). */
export function parseStudentLeaveForm(
  f: Record<string, string>,
  today: string,
  onBehalf = false,
): { ok: true; data: StudentLeaveInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const from = (f.from ?? "").trim();
  const to = (f.to ?? "").trim() || from;
  if (!isYmd(from)) errors.from = "date";
  else if (!onBehalf && from < addDays(today, -STUDENT_LEAVE_PAST_DAYS)) errors.from = "tooOld";
  else if (from > addDays(today, STUDENT_LEAVE_AHEAD_DAYS)) errors.from = "tooFar";
  if (!isYmd(to)) errors.to = "date";
  else if (!errors.from && to < from) errors.to = "beforeFrom";
  else if (!errors.from && daysFrom(from, to).length > STUDENT_LEAVE_MAX_SPAN) errors.to = "tooLong";
  const reason = (f.reason ?? "").trim().replace(/\s+/g, " ");
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) errors.reason = "reason";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { from, to, reason } };
}

/** The range lies inside the session (both "YYYY-MM-DD"). */
export const insideSession = (r: { from: string; to: string }, s: { from: string; to: string }) => r.from >= s.from && r.to <= s.to;
