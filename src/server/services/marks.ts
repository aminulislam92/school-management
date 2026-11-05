// Marks entry rules (US-7.2). Pure functions: no database, so every rule has a unit test.
//   - who sits a subject: compulsory (for everyone, or for the student's group), religion
//     (only the student's own religion), optional (only students who chose it / their 4th subject)
//   - a mark: 0 up to the part's full marks, at most 2 decimals (৩৫.৫); "absent" has no marks
import type { Religion, SubjectType } from "@prisma/client";
import { toEnglishDigits } from "@/lib/bangla";
import type { MarksSplit } from "./marks-split";

export type SubjectSetup = { type: SubjectType; groupId: number | null }; // the class's ClassSubject rows for one subject
export type SubjectInfo = { id: number; paperOfId: number | null; religion: Religion | null };
export type StudentInfo = { groupId: number | null; religion: Religion; electives: readonly number[]; optionalSubjectId: number | null };

/** Does this student sit this subject? A subject no longer in academic setup: everyone (nothing is hidden by surprise). */
export function sitsSubject(subject: SubjectInfo, setup: readonly SubjectSetup[], s: StudentInfo): boolean {
  const mine = setup.filter((r) => r.groupId === null || r.groupId === s.groupId);
  if (setup.length === 0) return true;
  if (mine.length === 0) return false; // another group's subject
  return mine.some((r) => {
    if (r.type === "COMPULSORY") return true;
    if (r.type === "RELIGION") return subject.religion === null || subject.religion === s.religion;
    // OPTIONAL: chosen as an elective (stored per paper), or the 4th subject (stored as the parent)
    return s.electives.includes(subject.id) || s.optionalSubjectId === subject.id || (subject.paperOfId !== null && s.optionalSubjectId === subject.paperOfId);
  });
}

export const MARK_PARTS = ["written", "mcq", "practical"] as const;
export type MarkPart = (typeof MARK_PARTS)[number];
export type MarkEntry = { written: string | null; mcq: string | null; practical: string | null; isAbsent: boolean };
export type RawMark = { written?: string; mcq?: string; practical?: string; absent?: boolean };

/**
 * One student's row as typed. Empty = not given. Returns the clean row, null for an empty row
 * (nothing given, not absent), or the first problem.
 */
export function parseMarkRow(raw: RawMark, split: MarksSplit): { ok: true; mark: MarkEntry | null } | { ok: false; error: "number" | "aboveFull" | "noPart"; part: MarkPart } {
  if (raw.absent) return { ok: true, mark: { written: null, mcq: null, practical: null, isAbsent: true } };
  const out: MarkEntry = { written: null, mcq: null, practical: null, isAbsent: false };
  for (const part of MARK_PARTS) {
    const t = toEnglishDigits(raw[part] ?? "").trim();
    if (t === "") continue;
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return { ok: false, error: "number", part };
    const full = split[`${part}Full`];
    if (full === 0) return { ok: false, error: "noPart", part };
    if (Number(t) > full) return { ok: false, error: "aboveFull", part };
    out[part] = Number(t).toFixed(2);
  }
  return { ok: true, mark: MARK_PARTS.some((p) => out[p] !== null) ? out : null };
}

/** Total of the given parts, 2 decimals ("৮৫.৫০"); null when absent or nothing given. */
export function markTotal(m: MarkEntry | null): string | null {
  if (!m || m.isAbsent) return null;
  const parts = MARK_PARTS.map((p) => m[p]).filter((x): x is string => x !== null);
  if (parts.length === 0) return null;
  return (parts.reduce((s, x) => s + Math.round(Number(x) * 100), 0) / 100).toFixed(2);
}

/** For the audit log: "W 45 · M 20" / "absent" / "—". */
export function markLabel(m: MarkEntry | null): string {
  if (!m) return "—";
  if (m.isAbsent) return "absent";
  return MARK_PARTS.filter((p) => m[p] !== null).map((p) => `${p[0].toUpperCase()} ${Number(m[p])}`).join(" · ");
}
