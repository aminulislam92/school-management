// Scheduled publishing (T4.9a). No database, no "server-only": the form imports it too.
//   A result is "published" when status = PUBLISHED. With `publishedAt` in the future it is
//   SCHEDULED: nobody outside the office sees it until then. So the portal (T6) and the SMS
//   (T5) must use `isVisible`, not the status alone. No job flips anything at the time: the
//   result simply becomes visible once the clock passes `publishedAt`.
//   Times are typed in Bangladesh time (UTC+6, no daylight saving).
export const DHAKA_OFFSET_MIN = 6 * 60;
export const MAX_DAYS_AHEAD = 90;

/** "2026-11-07T10:00" (an <input type="datetime-local">, Dhaka time) → Date, or null. */
export function parseDhakaTime(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const utc = Date.UTC(y, mo - 1, d, h, mi) - DHAKA_OFFSET_MIN * 60_000;
  const back = new Date(utc + DHAKA_OFFSET_MIN * 60_000);
  // reject 2026-02-30, 25:00 and the like (Date.UTC would roll them over)
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h || back.getUTCMinutes() !== mi) return null;
  return new Date(utc);
}

/** Date → "2026-11-07T10:00" in Dhaka time, for the input's default value. */
export function toDhakaInput(d: Date): string {
  const x = new Date(d.getTime() + DHAKA_OFFSET_MIN * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${x.getUTCFullYear()}-${p(x.getUTCMonth() + 1)}-${p(x.getUTCDate())}T${p(x.getUTCHours())}:${p(x.getUTCMinutes())}`;
}

/** A good default: tomorrow 10:00 in Dhaka. */
export function defaultPublishTime(now: Date): string {
  const tomorrow = toDhakaInput(new Date(now.getTime() + 24 * 3600_000)).slice(0, 10);
  return `${tomorrow}T10:00`;
}

/** The time must be at least a minute ahead and at most MAX_DAYS_AHEAD days ahead. */
export function checkPublishTime(s: string, now: Date): { ok: true; at: Date } | { ok: false; error: "time" | "past" | "tooFar" } {
  const at = parseDhakaTime(s);
  if (!at) return { ok: false, error: "time" };
  if (at.getTime() < now.getTime() + 60_000) return { ok: false, error: "past" };
  if (at.getTime() > now.getTime() + MAX_DAYS_AHEAD * 86_400_000) return { ok: false, error: "tooFar" };
  return { ok: true, at };
}

export type PublishState = "DRAFT" | "PROCESSED" | "SCHEDULED" | "PUBLISHED";
export function publishState(b: { status: "DRAFT" | "PROCESSED" | "PUBLISHED"; publishedAt: Date | null }, now: Date): PublishState {
  if (b.status === "PUBLISHED" && b.publishedAt && b.publishedAt.getTime() > now.getTime()) return "SCHEDULED";
  return b.status;
}

/** May students and guardians see it now? (portal, marksheet download, SMS) */
export const isVisible = (b: { status: "DRAFT" | "PROCESSED" | "PUBLISHED"; publishedAt: Date | null }, now: Date) =>
  b.status === "PUBLISHED" && !!b.publishedAt && b.publishedAt.getTime() <= now.getTime();
