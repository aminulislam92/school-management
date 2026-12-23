// The three result lists (US-7.6, T4.11), all from one processed batch (its snapshot):
//   tabulation  one row per student (by section, roll), one column per subject: marks + grade,
//               then total, GPA, grade, result, merit
//   merit       passed students by merit (GPA → total → roll, as processing placed them)
//   failed      students who failed, by merit (fewer failed subjects → total → roll; their places
//               follow the passed), with the subjects they failed in
//   meritAll    everyone by merit: the passed, then the failed
//   (a subject the school doesn't count, T4.21: marked in the header, never in the failed list)
// No database here (only BatchDetail's shape), so the page, the PDF and the Excel file all
// show the same rows, and the rules have unit tests.
import type { BatchDetail } from "./review";

type Result = BatchDetail["results"][number];
export type SheetSubject = { key: string; code: string; nameBn: string; nameEn: string; extra: boolean }; // extra: not counted (T4.21)
export type SheetCell = { obtained: number; letter: string; failed: boolean; absent: boolean; missing: boolean; fourth: boolean } | null;

const byRoll = (a: Result, b: Result) => a.enrollment.section.name.localeCompare(b.enrollment.section.name) || a.enrollment.roll - b.enrollment.roll;

function row(r: Result) {
  return {
    resultId: r.id, studentCode: r.enrollment.student.studentCode, nameBn: r.enrollment.student.nameBn, nameEn: r.enrollment.student.nameEn,
    section: r.enrollment.section.name, roll: r.enrollment.roll,
    total: r.totalMarks, gpa: r.gpa, graded: r.details.graded, letter: r.letterGrade || "—", passed: r.isPassed,
    merit: r.meritPosition, sectionMerit: r.details.sectionPosition, failedCount: r.failedSubjects,
  };
}

/** Subjects in the order students first have them (compulsory first, as processing listed them). */
export function sheetSubjects(results: readonly Result[]): SheetSubject[] {
  const seen = new Map<string, SheetSubject>();
  for (const r of results) for (const s of r.details.subjects) if (!seen.has(s.key)) seen.set(s.key, { key: s.key, code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, extra: s.kind === "EXTRA" });
  return [...seen.values()];
}

export function tabulation(results: readonly Result[]) {
  const subjects = sheetSubjects(results);
  return {
    subjects,
    rows: [...results].sort(byRoll).map((r) => ({
      ...row(r),
      cells: subjects.map((sub): SheetCell => {
        const s = r.details.subjects.find((x) => x.key === sub.key);
        return s ? { obtained: s.obtained, letter: s.letter ?? "—", failed: s.failed, absent: s.absent, missing: s.missing, fourth: s.kind === "FOURTH" } : null;
      }),
    })),
  };
}

export function meritList(results: readonly Result[]) {
  return results
    .filter((r) => r.isPassed)
    .sort((a, b) => (a.meritPosition ?? Infinity) - (b.meritPosition ?? Infinity) || byRoll(a, b))
    .map(row);
}

/** By merit place; no place (an irregular candidate) last, by roll. */
const byMerit = (a: Result, b: Result) => (a.meritPosition ?? Infinity) - (b.meritPosition ?? Infinity) || byRoll(a, b);

export function failedList(results: readonly Result[]) {
  return results
    .filter((r) => !r.isPassed)
    .sort(byMerit)
    .map((r) => ({ ...row(r), subjects: r.details.subjects.filter((s) => s.failed && s.kind !== "EXTRA").map((s) => ({ code: s.code, nameBn: s.nameBn, nameEn: s.nameEn, absent: s.absent, missing: s.missing })) }));
}

/** Everyone, passed and failed, in one merit order (the failed after the passed). */
export function meritAllList(results: readonly Result[]) {
  return [...results].sort(byMerit).map(row);
}

export type SheetKind = "tabulation" | "merit" | "failed" | "meritAll";
export const SHEET_KINDS: readonly SheetKind[] = ["tabulation", "merit", "meritAll", "failed"];
