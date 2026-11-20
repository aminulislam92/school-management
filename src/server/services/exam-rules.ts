// T9.1: subjects that are taught but not always examined. Pure: no database, so it has tests.
//
// Every class subject has three switches (the class's default; each exam may change them):
//   marks     REQUIRED  everyone's marks (missing → F, as always)
//             OPTIONAL  a sheet, but blank is fine: a student without marks simply doesn't have the
//                       subject in that exam's result; it never counts (no GPA from some students'
//                       10 subjects and others' 9)
//             NONE      no sheet, not in results
//   counts    in pass/fail, GPA, total and merit (T4.21) — only REQUIRED marks can count
//   routine   in the exam routine and on the admit card
// Only a compulsory subject has these; an elective or a religion subject is a normal exam subject.
//
// An exam keeps its own copy of who sits each subject (the class's setup rows: type, group,
// counts) — `sits`. Later changes to the class's setup never change an exam or its results.
import type { MarksMode, SubjectType } from "@prisma/client";

export const MARKS_MODES = ["REQUIRED", "OPTIONAL", "NONE"] as const satisfies readonly MarksMode[];
export const isMarksMode = (v: unknown): v is MarksMode => (MARKS_MODES as readonly unknown[]).includes(v);

export type SitRow = { type: SubjectType; groupId: number | null; counts: boolean };
export type SubjectRules = { marksMode: MarksMode; countsInResult: boolean; inRoutine: boolean };

/** The switches as they may be: a non-compulsory subject is a normal one; only REQUIRED marks count. */
export function normalRules(type: SubjectType, r: SubjectRules): SubjectRules {
  if (type !== "COMPULSORY") return { marksMode: "REQUIRED", countsInResult: true, inRoutine: r.inRoutine };
  return { marksMode: r.marksMode, countsInResult: r.marksMode === "REQUIRED" && r.countsInResult, inRoutine: r.inRoutine };
}

/** The setup rows of one subject in one class → what an exam keeps. */
export const snapshotSits = (rows: readonly { type: SubjectType; groupId: number | null; countsInResult: boolean; marksMode?: MarksMode }[]): SitRow[] =>
  rows.map((r) => ({ type: r.type, groupId: r.groupId, counts: r.countsInResult && (r.marksMode ?? "REQUIRED") === "REQUIRED" }));

/** A stored copy → rows, or null (an older exam subject: use the class's setup). */
export function readSits(stored: unknown): SitRow[] | null {
  if (!Array.isArray(stored)) return null;
  const rows: SitRow[] = [];
  for (const x of stored) {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.type !== "COMPULSORY" && o.type !== "OPTIONAL" && o.type !== "RELIGION") return null;
    if (o.groupId !== null && !Number.isInteger(o.groupId)) return null;
    rows.push({ type: o.type, groupId: (o.groupId as number | null) ?? null, counts: o.counts !== false });
  }
  return rows;
}

/** Counts for a student of this group: the rows for them (none = a subject outside the setup: counts). */
export function countsFor(sits: readonly SitRow[], groupId: number | null): boolean {
  const mine = sits.filter((r) => r.groupId === null || r.groupId === groupId);
  return mine.length === 0 || mine.some((r) => r.counts);
}

/** The exam's "counts" switch changed: every row follows (OPTIONAL / NONE never count). */
export const withCounts = (sits: readonly SitRow[], counts: boolean, marksMode: MarksMode): SitRow[] =>
  sits.map((r) => ({ ...r, counts: r.type !== "COMPULSORY" || (marksMode === "REQUIRED" && counts) }));

/** Does any row make this a compulsory subject (the only kind with switches)? */
export const isCompulsory = (sits: readonly SitRow[]) => sits.length > 0 && sits.every((r) => r.type === "COMPULSORY");
