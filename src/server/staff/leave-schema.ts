// Staff leave rules (T8). No database access, so the forms can import it and every rule has a test.
//
//   types     a kind of leave (casual, sick ...) with an optional yearly quota (null = no limit)
//   days      a request counts the school days between from and to (both included): weekly days
//             off and holidays are left out. A request with no school day in it is refused.
//             The days count in the calendar year of `from`.
//   overlap   one staff member can't have two waiting/approved requests on the same day
//   quota     going over the yearly quota only warns (the admin decides; the leave may be unpaid)
//   cancel    the applicant may take a request back while it waits, or after approval until the
//             leave starts; after that only the admin can (revoke)
//   past      staff may apply up to LEAVE_PAST_DAYS back (sick leave is often asked afterwards);
//             the admin, applying for someone, may go back further
import type { LeaveStatus } from "@prisma/client";
import { z } from "zod";
import { addDays, isYmd } from "@/lib/dates";
import { daysFrom } from "@/server/services/school-days";

export const LEAVE_STATUSES = ["PENDING", "APPROVED", "DECLINED", "CANCELLED"] as const satisfies readonly LeaveStatus[];
export const LEAVE_MAX_SPAN = 200; // calendar days in one request (maternity leave is about 6 months)
export const LEAVE_PAST_DAYS = 30;
export const LEAVE_AHEAD_DAYS = 366;
export const REASON_MIN = 3;
export const REASON_MAX = 500;
export const NOTE_MAX = 300;

// ── Leave types ───────────────────────────────────────────────────────────

const name = z.string().trim().min(1, { message: "name" }).max(60, { message: "name" });

export const LeaveTypeInput = z.object({
  nameBn: name,
  nameEn: name,
  // "" = no yearly limit
  daysPerYear: z
    .string()
    .trim()
    .regex(/^\d{0,3}$/, { message: "days" })
    .transform((s) => (s === "" ? null : Number(s)))
    .refine((n) => n === null || (n >= 1 && n <= 366), { message: "days" }),
  sortOrder: z
    .string()
    .trim()
    .regex(/^\d{0,3}$/, { message: "order" })
    .transform((s) => (s === "" ? 0 : Number(s))),
});
export type LeaveTypeInput = z.infer<typeof LeaveTypeInput>;
export const LEAVE_TYPE_FIELDS = ["nameBn", "nameEn", "daysPerYear", "sortOrder"] as const;

export function parseLeaveTypeForm(values: Record<string, string>) {
  const r = LeaveTypeInput.safeParse(Object.fromEntries(LEAVE_TYPE_FIELDS.map((k) => [k, values[k] ?? ""])));
  if (r.success) return { ok: true as const, data: r.data };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[String(i.path[0])] ??= i.message;
  return { ok: false as const, errors };
}

// ── Applying ──────────────────────────────────────────────────────────────

export type LeaveInput = { typeId: number; from: string; to: string; reason: string };
export const LEAVE_FIELDS = ["typeId", "from", "to", "reason"] as const;

/**
 * The apply form. `today` is the Dhaka date; `onBehalf` = the admin applying for someone (no
 * limit on how far back). Errors are field → message key.
 */
export function parseLeaveForm(
  f: Record<string, string>,
  today: string,
  onBehalf = false,
): { ok: true; data: LeaveInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const typeId = Number(f.typeId);
  if (!Number.isInteger(typeId) || typeId <= 0) errors.typeId = "type";
  const from = (f.from ?? "").trim();
  const to = (f.to ?? "").trim() || from; // one day: "to" may be left empty
  if (!isYmd(from)) errors.from = "date";
  else if (!onBehalf && from < addDays(today, -LEAVE_PAST_DAYS)) errors.from = "tooOld";
  else if (from > addDays(today, LEAVE_AHEAD_DAYS)) errors.from = "tooFar";
  if (!isYmd(to)) errors.to = "date";
  else if (!errors.from && to < from) errors.to = "beforeFrom";
  else if (!errors.from && daysFrom(from, to).length > LEAVE_MAX_SPAN) errors.to = "tooLong";
  const reason = (f.reason ?? "").trim().replace(/\s+/g, " ");
  if (reason.length < REASON_MIN || reason.length > REASON_MAX) errors.reason = "reason";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { typeId, from, to, reason } };
}

/** The admin's note on a decision: trimmed, one line, cut to NOTE_MAX; "" → null. */
export function cleanLeaveNote(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, " ").slice(0, NOTE_MAX);
  return s === "" ? null : s;
}

// ── Counting ──────────────────────────────────────────────────────────────

/** School days from `from` to `to` (both included), leaving out the days in `off`. */
export function leaveDays(from: string, to: string, off: ReadonlySet<string> | ReadonlyMap<string, unknown>): string[] {
  return daysFrom(from, to).filter((d) => !off.has(d));
}

/** Two date ranges share at least one day. */
export const rangesOverlap = (a: { from: string; to: string }, b: { from: string; to: string }) => a.from <= b.to && b.from <= a.to;

/** Requests that still hold days: waiting or approved. */
export const holdsDays = (s: LeaveStatus) => s === "PENDING" || s === "APPROVED";

/** May the applicant take this request back today? */
export function canCancel(r: { status: LeaveStatus; from: string }, today: string): boolean {
  return r.status === "PENDING" || (r.status === "APPROVED" && r.from > today);
}

export type LeaveBalance = { typeId: number; quota: number | null; taken: number; waiting: number; left: number | null };

/**
 * One staff member's year, per leave type. `requests`: their requests of that year.
 * taken = approved days, waiting = days still waiting, left = quota − taken (never below 0).
 */
export function leaveBalances(
  types: readonly { id: number; daysPerYear: number | null }[],
  requests: readonly { typeId: number; status: LeaveStatus; days: number }[],
): LeaveBalance[] {
  return types.map((t) => {
    const mine = requests.filter((r) => r.typeId === t.id);
    const taken = mine.filter((r) => r.status === "APPROVED").reduce((a, r) => a + r.days, 0);
    const waiting = mine.filter((r) => r.status === "PENDING").reduce((a, r) => a + r.days, 0);
    return { typeId: t.id, quota: t.daysPerYear, taken, waiting, left: t.daysPerYear === null ? null : Math.max(0, t.daysPerYear - taken) };
  });
}

/** Days over the quota if `days` more were approved (0 = within it, or no quota). */
export function overQuota(quota: number | null, taken: number, days: number): number {
  return quota === null ? 0 : Math.max(0, taken + days - quota);
}

/** The year a request counts in. */
export const leaveYear = (from: string) => Number(from.slice(0, 4));
