// When teachers may enter marks (US-7.2): the exam's marks deadline and the admin's extensions.
// No database access, so the forms can import it (and every rule has a unit test).
//
//   locked    the admin locked the exam's marks → nobody, the admin neither (unlock first)
//   admin     the admin may always enter marks (unless locked)
//   deadline  none → open; until the deadline (Bangladesh time, inclusive) → open
//   after it  closed for teachers — unless the admin gave this teacher an extension that hasn't
//             run out: for the whole exam, or for one sheet (one section's subject)
// Times are typed in Bangladesh time like the result publishing time (publish-time.ts).
import { parseDhakaTime } from "@/server/results/publish-time";

export type MarksExtension = { sectionId: number | null; examSubjectId: number | null; until: Date };
export type EntryState =
  | { open: true; why: "admin" | "noDeadline" | "beforeDeadline" | "extended"; until: Date | null }
  | { open: false; why: "locked" | "closed"; deadline: Date | null };

export function entryState(x: {
  locked: boolean; deadline: Date | null; isAdmin: boolean; now: Date;
  extensions: readonly MarksExtension[]; sheet: { sectionId: number; examSubjectId: number };
}): EntryState {
  if (x.locked) return { open: false, why: "locked", deadline: x.deadline };
  if (x.isAdmin) return { open: true, why: "admin", until: null };
  if (!x.deadline) return { open: true, why: "noDeadline", until: null };
  if (x.now.getTime() <= x.deadline.getTime()) return { open: true, why: "beforeDeadline", until: x.deadline };
  const forSheet = (e: MarksExtension) => e.sectionId === null || (e.sectionId === x.sheet.sectionId && e.examSubjectId === x.sheet.examSubjectId);
  const until = x.extensions.filter((e) => forSheet(e) && e.until.getTime() > x.now.getTime()).reduce<Date | null>((best, e) => (!best || e.until > best ? e.until : best), null);
  if (until) return { open: true, why: "extended", until };
  return { open: false, why: "closed", deadline: x.deadline };
}

/** The deadline field ("" = no deadline). A time already past is allowed: it closes entry now. */
export function parseDeadline(raw: string): { ok: true; deadline: Date | null } | { ok: false; error: "time" } {
  if (raw.trim() === "") return { ok: true, deadline: null };
  const d = parseDhakaTime(raw);
  return d ? { ok: true, deadline: d } : { ok: false, error: "time" };
}

export const EXTENSION_MAX_DAYS = 30;
export const REASON_MIN = 3;
export const REASON_MAX = 200;

export type ExtensionInput = { staffId: number; sheet: { sectionId: number; examSubjectId: number } | null; until: Date; reason: string };

/** Fields: staffId, sheet ("" = the whole exam, else "<sectionId>:<examSubjectId>"), until (Dhaka time), reason. */
export function parseExtensionForm(f: Record<string, string>, now: Date): { ok: true; data: ExtensionInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const staffId = Number(f.staffId);
  if (!Number.isInteger(staffId) || staffId <= 0) errors.staffId = "teacher";
  let sheet: ExtensionInput["sheet"] = null;
  if ((f.sheet ?? "") !== "") {
    const m = /^(\d+):(\d+)$/.exec(f.sheet);
    if (m) sheet = { sectionId: Number(m[1]), examSubjectId: Number(m[2]) };
    else errors.sheet = "sheet";
  }
  const until = parseDhakaTime(f.until ?? "");
  if (!until) errors.until = "time";
  else if (until.getTime() <= now.getTime()) errors.until = "past";
  else if (until.getTime() > now.getTime() + EXTENSION_MAX_DAYS * 86_400_000) errors.until = "tooFar";
  const reason = (f.reason ?? "").trim().replace(/\s+/g, " ").slice(0, REASON_MAX);
  if (reason.length < REASON_MIN) errors.reason = "reason";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { staffId, sheet, until: until!, reason } };
}
