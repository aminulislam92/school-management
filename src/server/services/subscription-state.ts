// What a school's subscription means today (US-0.3, T6.1). Pure, so it is easy to test.
//
//   TRIAL / ACTIVE ──(end day passed)──▶ GRACE (7 more days, everything still works)
//   GRACE ──(grace over)──▶ SUSPENDED: view-only — pages open, nothing new can be saved
//   (blocking the saves is T6.2). The data is never deleted. A new subscription entered by
//   the super admin opens the school again at once.
//
// This is NOT School.status: that one is the super admin's own switch (SUSPENDED there
// = nobody can log in at all). Subscription state never logs anyone out.
import { addDays, dhakaDayEnd, toDhakaYmd } from "@/lib/dates";

export const GRACE_DAYS = 7;
export const WARN_DAYS = 7;
const DAY = 86_400_000;

export type SubStatus = "TRIAL" | "ACTIVE" | "GRACE" | "SUSPENDED" | "CANCELLED";
export type SubRow = { id: number; status: SubStatus; startsAt: Date; endsAt: Date; graceEndsAt: Date | null };

/**
 * The subscription that decides today: the newest one that has started (not cancelled).
 * `hasNext`: another one is already entered to start after it (a renewal) — then its end
 * needs no warning and no grace.
 */
export function currentSubscription<T extends SubRow>(subs: readonly T[], now: Date): { current: T | null; hasNext: boolean } {
  const live = subs.filter((s) => s.status !== "CANCELLED");
  const started = live.filter((s) => s.startsAt <= now).sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  const current = started[0] ?? null;
  if (!current) {
    // Nothing has started yet (a subscription entered for later): the upcoming one, as is.
    const next = live.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0] ?? null;
    return { current: next, hasNext: false };
  }
  return { current, hasNext: live.some((s) => s.id !== current.id && s.startsAt > current.startsAt) };
}

/** The last moment of grace: the end of the 7th Dhaka day after the end day. */
export const graceEnd = (endsAt: Date) => dhakaDayEnd(addDays(toDhakaYmd(endsAt), GRACE_DAYS));

/**
 * Where the subscription should be now. Several steps at once when the job missed days
 * (ended 10 days ago → straight to SUSPENDED). null = nothing to change.
 */
export function nextState(sub: SubRow, now: Date, hasNext: boolean): { status: SubStatus; graceEndsAt: Date | null } | null {
  if (hasNext || sub.startsAt > now) return null;
  let status = sub.status;
  let grace = sub.graceEndsAt;
  if ((status === "TRIAL" || status === "ACTIVE") && sub.endsAt < now) {
    status = "GRACE";
    grace = graceEnd(sub.endsAt);
  }
  if (status === "GRACE" && !grace) grace = graceEnd(sub.endsAt); // set to GRACE by hand
  if (status === "GRACE" && grace! < now) status = "SUSPENDED";
  return status === sub.status && grace?.getTime() === sub.graceEndsAt?.getTime() ? null : { status, graceEndsAt: grace };
}

export type Phase = "none" | "ok" | "ending" | "grace" | "suspended";
export type Access = {
  phase: Phase;
  readOnly: boolean; // true only when SUSPENDED: pages open, nothing new is saved
  status: SubStatus | null;
  endsAt: Date | null;
  graceEndsAt: Date | null;
  daysLeft: number | null; // Dhaka calendar days to the end (ok, ending) or to the end of grace (grace); 0 = today
};

/**
 * What the school panel shows and allows. Read from the stored status, and also from the
 * dates — so a school whose job hasn't run yet today is already in grace / view-only.
 * No subscription at all (very old data): full access, nothing to show.
 */
export function subscriptionAccess(subs: readonly SubRow[], now: Date): Access {
  const { current, hasNext } = currentSubscription(subs, now);
  if (!current) return { phase: "none", readOnly: false, status: null, endsAt: null, graceEndsAt: null, daysLeft: null };
  const next = nextState(current, now, hasNext);
  const status = next?.status ?? current.status;
  const graceEndsAt = next?.graceEndsAt ?? current.graceEndsAt;
  const base = { status, endsAt: current.endsAt, graceEndsAt };
  // Calendar days in Dhaka: ends on the 10th, today the 6th → 4; on the 10th itself → 0 ("today").
  const days = (to: Date) => Math.max(0, Math.round((Date.parse(toDhakaYmd(to)) - Date.parse(toDhakaYmd(now))) / DAY));
  if (status === "SUSPENDED") return { ...base, phase: "suspended", readOnly: true, daysLeft: null };
  if (status === "GRACE") return { ...base, phase: "grace", readOnly: false, daysLeft: graceEndsAt ? days(graceEndsAt) : null };
  if (!hasNext && current.startsAt <= now && days(current.endsAt) <= WARN_DAYS) {
    return { ...base, phase: "ending", readOnly: false, daysLeft: days(current.endsAt) };
  }
  return { ...base, phase: "ok", readOnly: false, daysLeft: days(current.endsAt) };
}

/** Which reminder SMS is due for this subscription now (each goes once, by its refKey). */
export function reminderDue(access: Access): "ending" | "grace" | "suspended" | null {
  return access.phase === "ending" || access.phase === "grace" || access.phase === "suspended" ? access.phase : null;
}
export const reminderKey = (subId: number, kind: "ending" | "grace" | "suspended", phone: string) => `sub:${subId}:${kind}:${phone}`;
