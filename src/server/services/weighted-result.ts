// Business rule: the weighted final result (US-7.4, method "WEIGHTED"), e.g. half-yearly 30% +
// annual 70%. Pure functions: no database, so every rule has a unit test.
//
//   weights  each above 0, at least two exams, no exam twice, adding up to exactly 100
//   a paper  each part is weighted by its PERCENT in each exam, then put on the scale of the
//            "main" exam (the biggest weight; the later one on a tie). So a 20-mark class test
//            and a 100-mark annual exam count fairly: 90% and 80% at 50/50 → 85%.
//            The main exam's pass marks apply to the weighted marks.
//   absent   in one exam → 0 for that exam (PRD). Marks not entered also count 0, but are
//            reported (`missing`) so the admin sees what is still to be entered.
//   a paper or part not in an exam (e.g. a class test without MCQ) → the weights of the exams
//            that have it are scaled up to 100 for that paper / part (`reweighted`).
// The weighted papers then go through the usual GPA rules (services/gpa.ts).
import { gpaResult, type GpaResult, type GradeBand, type MarksRounding, type PaperInput, type SubjectInput } from "./gpa";

export type ExamWeight = { examId: number; weight: number };

export function checkWeights(weights: readonly ExamWeight[]): { ok: true } | { ok: false; error: "tooFew" | "notPositive" | "duplicate" | "notHundred"; total?: number } {
  if (weights.length < 2) return { ok: false, error: "tooFew" };
  if (weights.some((w) => !(w.weight > 0))) return { ok: false, error: "notPositive" };
  if (new Set(weights.map((w) => w.examId)).size !== weights.length) return { ok: false, error: "duplicate" };
  const total = weights.reduce((s, w) => s + Math.round(w.weight * 100), 0);
  if (total !== 10000) return { ok: false, error: "notHundred", total: total / 100 };
  return { ok: true };
}

const PARTS = ["written", "mcq", "practical"] as const;
type Split = PaperInput["split"];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** One paper (or a one-paper subject) across the weighted exams. `undefined` = not in that exam. */
export type WeightedPaper = { byExam: Readonly<Record<number, PaperInput | undefined>> };
export type WeightedSubjectInput = { key: string; kind: SubjectInput["kind"]; papers: readonly WeightedPaper[] };

export type ExamPart = { examId: number; obtained: number; full: number; percent: number; absent: boolean; missing: boolean };
export type WeightedPaperResult = { paper: PaperInput; perExam: ExamPart[]; reweighted: boolean; missing: boolean };

export function weightedPaper(p: WeightedPaper, weights: readonly ExamWeight[]): WeightedPaperResult {
  const present = weights.filter((w) => p.byExam[w.examId]);
  // The main exam: biggest weight among the exams that have this paper; later one on a tie.
  const main = present.reduce<ExamWeight | null>((best, w) => (!best || w.weight >= best.weight ? w : best), null);
  const perExam: ExamPart[] = weights.map((w) => {
    const e = p.byExam[w.examId];
    if (!e) return { examId: w.examId, obtained: 0, full: 0, percent: 0, absent: false, missing: false };
    const full = PARTS.reduce((s, part) => s + e.split[`${part}Full`], 0);
    const obtained = e.marks && !e.marks.absent ? r2(PARTS.reduce((s, part) => s + (e.marks![part] ?? 0), 0)) : 0;
    return { examId: w.examId, obtained, full, percent: full ? r2((obtained * 100) / full) : 0, absent: !!e.marks?.absent, missing: e.marks === null };
  });
  if (!main) {
    const empty: Split = { writtenFull: 0, writtenPass: 0, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 };
    return { paper: { split: empty, marks: null }, perExam, reweighted: false, missing: true };
  }
  const ref = p.byExam[main.examId]!.split;
  let reweighted = present.length !== weights.length;
  const marks = { written: null as number | null, mcq: null as number | null, practical: null as number | null, absent: false };
  for (const part of PARTS) {
    const refFull = ref[`${part}Full`];
    if (refFull === 0) continue;
    const having = present.filter((w) => p.byExam[w.examId]!.split[`${part}Full`] > 0);
    const total = having.reduce((s, w) => s + w.weight, 0);
    if (having.length !== weights.length) reweighted = true;
    let share = 0; // weighted fraction of the part, 0..1
    for (const w of having) {
      const e = p.byExam[w.examId]!;
      const got = e.marks && !e.marks.absent ? (e.marks[part] ?? 0) : 0; // absent / not entered → 0
      share += (w.weight / total) * (got / e.split[`${part}Full`]);
    }
    marks[part] = r2(share * refFull);
  }
  const missing = perExam.some((x) => x.missing);
  return { paper: { split: ref, marks }, perExam, reweighted, missing };
}

export type WeightedResult = GpaResult & {
  weighted: { key: string; papers: WeightedPaperResult[] }[];
};

/** The final result from several exams: weighted papers, then the usual GPA rules. */
export function weightedGpa(subjects: readonly WeightedSubjectInput[], weights: readonly ExamWeight[], scale: readonly GradeBand[], rounding: MarksRounding = "NONE"): WeightedResult {
  const weighted = subjects.map((s) => ({ key: s.key, papers: s.papers.map((p) => weightedPaper(p, weights)) }));
  const gpa = gpaResult(
    subjects.map((s, i) => ({ key: s.key, kind: s.kind, papers: weighted[i].papers.map((p) => p.paper) })),
    scale,
    rounding, // the weighted marks of each part are made whole like any other marks
  );
  // A subject the student had no marks for in ANY exam stays "missing" (F), like the plain rule.
  for (const sub of gpa.subjects) {
    const w = weighted.find((x) => x.key === sub.key)!;
    if (w.papers.every((p) => p.perExam.every((e) => e.missing || e.full === 0))) sub.missing = true;
  }
  return { ...gpa, weighted };
}
