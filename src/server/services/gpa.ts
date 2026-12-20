// Business rule: subject grades and GPA on the Bangladeshi 5.00 scale (US-7.3).
// Pure functions: no database, so every rule has a unit test (gpa.test.ts).
//
//   subject  marks of all its papers are added up; the percent picks the grade from the scale.
//            F when any part (written / MCQ / practical) is below its pass mark — for a
//            two-paper subject the parts of both papers are added first (board rule) —
//            or when the student was absent / has no marks.
//   GPA      compulsory subjects (religion counts as compulsory) give their points;
//            an EXTRA subject (the school doesn't count it, e.g. Physical Education; T4.21) gets
//            its own grade, but stays out of the GPA, pass/fail, the total marks and the merit;
//            any compulsory F → GPA 0.00 (failed);
//            the 4th subject adds only what is above 2 (A+ 5 → +3, B 3 → +1, F → nothing);
//            GPA = points ÷ number of compulsory subjects, at most 5.00, two decimals.
// Marks may have two decimals (৩৫.৫); everything is counted in hundredths, so no float drift.
// Rounding (the school's choice, SchoolSetting.marksRounding): each part's marks of a subject
// (both papers added) are made whole before the pass check and the grade — HALF_UP: 32.5 → 33,
// 32.4 → 32; UP: any fraction up (32.1 → 33); NONE (default): kept as they are.

export const MARKS_ROUNDINGS = ["NONE", "HALF_UP", "UP"] as const;
export type MarksRounding = (typeof MARKS_ROUNDINGS)[number];

/** A part's marks (in hundredths) made whole by the school's rule. */
function roundPart(got: number, rounding: MarksRounding): number {
  if (rounding === "HALF_UP") return Math.floor((got + 50) / 100) * 100;
  if (rounding === "UP") return Math.ceil(got / 100) * 100;
  return got;
}

export type GradeBand = { minPercent: number; maxPercent: number; letter: string; point: number; isFail: boolean };

/** The default scale (PRD US-7.3). Schools can change theirs (GradeScale / GradeScaleItem). */
export const DEFAULT_SCALE: readonly GradeBand[] = [
  { minPercent: 80, maxPercent: 100, letter: "A+", point: 5, isFail: false },
  { minPercent: 70, maxPercent: 79.99, letter: "A", point: 4, isFail: false },
  { minPercent: 60, maxPercent: 69.99, letter: "A-", point: 3.5, isFail: false },
  { minPercent: 50, maxPercent: 59.99, letter: "B", point: 3, isFail: false },
  { minPercent: 40, maxPercent: 49.99, letter: "C", point: 2, isFail: false },
  { minPercent: 33, maxPercent: 39.99, letter: "D", point: 1, isFail: false },
  { minPercent: 0, maxPercent: 32.99, letter: "F", point: 0, isFail: true },
];

const PARTS = ["written", "mcq", "practical"] as const;
type Part = (typeof PARTS)[number];
const h = (n: number) => Math.round(n * 100); // to hundredths
const fromH = (n: number) => Math.round(n) / 100;

/** The band for a percent: the highest band whose minimum it reaches. Empty scale → null (comment-only classes). */
export function gradeFor(percent: number, scale: readonly GradeBand[]): GradeBand | null {
  const bands = [...scale].sort((a, b) => b.minPercent - a.minPercent);
  if (bands.length === 0) return null;
  return bands.find((b) => percent >= b.minPercent) ?? bands[bands.length - 1];
}

/** The fail band of a scale (the lowest point), for a subject failed on a part or absence. */
const failBand = (scale: readonly GradeBand[]) => [...scale].sort((a, b) => a.point - b.point)[0] ?? null;

export type PaperInput = {
  split: { writtenFull: number; writtenPass: number; mcqFull: number; mcqPass: number; practicalFull: number; practicalPass: number };
  /** null = no marks entered. */
  marks: { written: number | null; mcq: number | null; practical: number | null; absent: boolean } | null;
};
export type SubjectKind = "COMPULSORY" | "FOURTH" | "EXTRA";
export type SubjectInput = { key: string; kind: SubjectKind; papers: readonly PaperInput[] };

export type SubjectResult = {
  key: string;
  kind: SubjectKind;
  obtained: number; // marks of all papers
  full: number;
  percent: number; // two decimals
  letter: string | null;
  point: number | null;
  failed: boolean;
  /** why it is F (besides a low percent) */
  failedParts: Part[];
  absent: boolean;
  missing: boolean; // a paper without any marks
  /** each part (CQ / MCQ / practical) of all papers together, for the marksheet; a part the subject doesn't have is left out */
  parts: Partial<Record<Part, { obtained: number; full: number }>>;
};

export function subjectResult(s: SubjectInput, scale: readonly GradeBand[], rounding: MarksRounding = "NONE"): SubjectResult {
  let obtained = 0;
  let full = 0;
  const partGot: Record<Part, number> = { written: 0, mcq: 0, practical: 0 };
  const partPass: Record<Part, number> = { written: 0, mcq: 0, practical: 0 };
  const partFull: Record<Part, number> = { written: 0, mcq: 0, practical: 0 };
  let absent = false;
  let missing = false;
  for (const p of s.papers) {
    for (const part of PARTS) {
      partFull[part] += h(p.split[`${part}Full`]);
      partPass[part] += h(p.split[`${part}Pass`]);
      full += h(p.split[`${part}Full`]);
    }
    if (!p.marks) {
      missing = true;
      continue;
    }
    if (p.marks.absent) {
      absent = true;
      continue;
    }
    for (const part of PARTS) partGot[part] += h(p.marks[part] ?? 0);
  }
  for (const part of PARTS) {
    partGot[part] = roundPart(partGot[part], rounding);
    obtained += partGot[part];
  }
  const failedParts = PARTS.filter((part) => partFull[part] > 0 && partGot[part] < partPass[part]);
  const percent = full === 0 ? 0 : Math.round((obtained * 10000) / full) / 100;
  let band = gradeFor(percent, scale);
  const failed = absent || missing || failedParts.length > 0 || (band?.isFail ?? false);
  if (failed && band && !band.isFail) band = failBand(scale);
  const parts: SubjectResult["parts"] = {};
  for (const part of PARTS) if (partFull[part] > 0) parts[part] = { obtained: fromH(partGot[part]), full: fromH(partFull[part]) };
  return {
    key: s.key, kind: s.kind, obtained: fromH(obtained), full: fromH(full), percent,
    letter: band?.letter ?? null, point: band?.point ?? null, failed, failedParts, absent, missing, parts,
  };
}

/**
 * One paper on its own, for the marksheet's row of a two-paper subject (Bangla 1st and 2nd paper):
 * its full marks, the marks got and each part. Only shown: the grade is the subject's (both papers
 * added, `subjectResult`), and the subject's rounding of fractions is not applied to a paper.
 */
export function paperMarks(p: PaperInput): { obtained: number; full: number; absent: boolean; missing: boolean; parts: SubjectResult["parts"] } {
  const parts: SubjectResult["parts"] = {};
  let obtained = 0;
  let full = 0;
  const absent = !!p.marks?.absent;
  for (const part of PARTS) {
    const f = h(p.split[`${part}Full`]);
    if (f <= 0) continue;
    const got = p.marks && !absent ? h(p.marks[part] ?? 0) : 0;
    parts[part] = { obtained: fromH(got), full: fromH(f) };
    obtained += got;
    full += f;
  }
  return { obtained: fromH(obtained), full: fromH(full), absent, missing: !p.marks, parts };
}

export type GpaResult = {
  subjects: SubjectResult[];
  /** null when the scale is empty (comment-only) or there is no compulsory subject */
  gpa: number | null;
  letter: string | null;
  passed: boolean;
  /** GPA before the 5.00 cap (shows how much the 4th subject added) */
  uncapped: number | null;
  totalMarks: number; // the counted subjects (not EXTRA), for the merit list
  fullMarks: number;
  failedCount: number; // compulsory subjects failed
};

export function gpaResult(subjects: readonly SubjectInput[], scale: readonly GradeBand[], rounding: MarksRounding = "NONE"): GpaResult {
  const results = subjects.map((s) => subjectResult(s, scale, rounding));
  const compulsory = results.filter((r) => r.kind === "COMPULSORY");
  const fourth = results.filter((r) => r.kind === "FOURTH");
  const failedCount = compulsory.filter((r) => r.failed).length;
  const counted = results.filter((r) => r.kind !== "EXTRA");
  const totalMarks = fromH(counted.reduce((s, r) => s + h(r.obtained), 0));
  const fullMarks = fromH(counted.reduce((s, r) => s + h(r.full), 0));
  const graded = scale.length > 0 && compulsory.length > 0;
  if (!graded) return { subjects: results, gpa: null, letter: null, passed: failedCount === 0, uncapped: null, totalMarks, fullMarks, failedCount };
  if (failedCount > 0) {
    return { subjects: results, gpa: 0, letter: failBand(scale)?.letter ?? "F", passed: false, uncapped: 0, totalMarks, fullMarks, failedCount };
  }
  let points = compulsory.reduce((s, r) => s + h(r.point ?? 0), 0);
  // Only one 4th subject counts; if several were sent, the best one.
  const bonus = Math.max(0, ...fourth.filter((r) => !r.failed).map((r) => h(r.point ?? 0) - 200));
  points += bonus;
  const uncapped = Math.round(points / compulsory.length) / 100;
  const gpa = Math.min(5, uncapped);
  return { subjects: results, gpa, letter: letterForGpa(gpa, scale), passed: true, uncapped, totalMarks, fullMarks, failedCount: 0 };
}

/** The letter of a GPA: the best band whose point the GPA reaches (4.50 → A, 5.00 → A+). */
export function letterForGpa(gpa: number, scale: readonly GradeBand[]): string | null {
  const bands = [...scale].sort((a, b) => b.point - a.point);
  return (bands.find((b) => gpa >= b.point) ?? bands[bands.length - 1])?.letter ?? null;
}
