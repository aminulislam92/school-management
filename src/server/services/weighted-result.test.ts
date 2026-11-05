import { describe, expect, it } from "vitest";
import { DEFAULT_SCALE, type PaperInput } from "./gpa";
import { checkWeights, weightedGpa, weightedPaper, type WeightedSubjectInput } from "./weighted-result";

const S70 = { writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 };
const CT20 = { writtenFull: 20, writtenPass: 7, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 };
const m = (written: number | null, mcq: number | null = null, split = S70): PaperInput => ({ split, marks: { written, mcq, practical: null, absent: false } });
const absent = (split = S70): PaperInput => ({ split, marks: { written: null, mcq: null, practical: null, absent: true } });
const HALF = 1;
const ANNUAL = 2;
const W = [{ examId: HALF, weight: 30 }, { examId: ANNUAL, weight: 70 }];

describe("weights", () => {
  it("at least two exams, each above 0, no repeats, exactly 100", () => {
    expect(checkWeights(W)).toEqual({ ok: true });
    expect(checkWeights([{ examId: 1, weight: 33.33 }, { examId: 2, weight: 33.33 }, { examId: 3, weight: 33.34 }])).toEqual({ ok: true });
    expect(checkWeights([{ examId: 1, weight: 100 }])).toEqual({ ok: false, error: "tooFew" });
    expect(checkWeights([{ examId: 1, weight: 0 }, { examId: 2, weight: 100 }])).toEqual({ ok: false, error: "notPositive" });
    expect(checkWeights([{ examId: 1, weight: 50 }, { examId: 1, weight: 50 }])).toEqual({ ok: false, error: "duplicate" });
    expect(checkWeights([{ examId: 1, weight: 30 }, { examId: 2, weight: 60 }])).toEqual({ ok: false, error: "notHundred", total: 90 });
  });
});

describe("one paper across exams", () => {
  it("same split: plain weighted marks per part (30% × 50 + 70% × 60 = 57)", () => {
    const r = weightedPaper({ byExam: { [HALF]: m(50, 20), [ANNUAL]: m(60, 25) } }, W);
    expect(r.paper.marks).toEqual({ written: 57, mcq: 23.5, practical: null, absent: false });
    expect(r.perExam.map((e) => [e.examId, e.obtained, e.percent])).toEqual([[HALF, 70, 70], [ANNUAL, 85, 85]]);
    expect(r.reweighted).toBe(false);
  });

  it("different full marks count by percent: a 20-mark test at 90% and the annual at 80%, 50/50 → 85%", () => {
    const r = weightedPaper({ byExam: { [HALF]: m(18, null, CT20), [ANNUAL]: m(56, 24) } }, [{ examId: HALF, weight: 50 }, { examId: ANNUAL, weight: 50 }]);
    // written: (0.5 × 18/20 + 0.5 × 56/70) × 70 = (0.45 + 0.40) × 70 = 59.5; MCQ only in the annual → its full weight: 24
    expect(r.paper.marks).toEqual({ written: 59.5, mcq: 24, practical: null, absent: false });
    expect([r.paper.split, r.reweighted]).toEqual([S70, true]);
  });

  it("absent in one exam → 0 for that exam", () => {
    const r = weightedPaper({ byExam: { [HALF]: absent(), [ANNUAL]: m(60, 25) } }, W);
    expect(r.paper.marks).toEqual({ written: 42, mcq: 17.5, practical: null, absent: false });
    expect(r.perExam[0]).toMatchObject({ absent: true, obtained: 0 });
  });

  it("not in one exam → the other exam's weight becomes 100%", () => {
    const r = weightedPaper({ byExam: { [ANNUAL]: m(60, 25) } }, W);
    expect([r.paper.marks, r.reweighted]).toEqual([{ written: 60, mcq: 25, practical: null, absent: false }, true]);
  });

  it("marks not entered count 0 and are reported", () => {
    const r = weightedPaper({ byExam: { [HALF]: { split: S70, marks: null }, [ANNUAL]: m(60, 25) } }, W);
    expect([r.paper.marks?.written, r.missing]).toEqual([42, true]);
  });
});

describe("weighted GPA", () => {
  const subject = (key: string, half: PaperInput | undefined, annual: PaperInput | undefined, kind: WeightedSubjectInput["kind"] = "COMPULSORY"): WeightedSubjectInput => ({ key, kind, papers: [{ byExam: { [HALF]: half, [ANNUAL]: annual } }] });

  it("grades come from the weighted percent, then the usual GPA rules", () => {
    // ban: 0.3×75 + 0.7×85 = 82 → A+ 5; math: 0.3×60 + 0.7×75 = 70.5 → A 4 → GPA 4.50
    const r = weightedGpa([subject("ban", m(55, 20), m(60, 25)), subject("math", m(45, 15), m(55, 20))], W, DEFAULT_SCALE);
    expect(r.subjects.map((s) => [s.key, s.percent, s.letter])).toEqual([["ban", 82, "A+"], ["math", 70.5, "A"]]);
    expect([r.gpa, r.letter, r.passed]).toEqual([4.5, "A", true]);
    expect(r.weighted[0].papers[0].perExam.map((e) => e.percent)).toEqual([75, 85]);
  });

  it("a part below pass after weighting → F (MCQ: 0.3×5 + 0.7×11 = 9.2 < 10)", () => {
    const r = weightedGpa([subject("sci", m(60, 5), m(60, 11))], W, DEFAULT_SCALE);
    expect([r.subjects[0].failedParts, r.gpa, r.passed]).toEqual([["mcq"], 0, false]);
  });

  it("absent in the half-yearly can still pass on a strong annual", () => {
    // 0.7 × 70 = 49 written (≥ 23), 0.7 × 30 = 21 MCQ (≥ 10): 70% → A
    const r = weightedGpa([subject("ban", absent(), m(70, 30))], W, DEFAULT_SCALE);
    expect([r.subjects[0].percent, r.subjects[0].letter, r.passed]).toEqual([70, "A", true]);
  });

  it("the 4th subject works the same as in a single exam", () => {
    const r = weightedGpa([subject("ban", m(60, 25), m(60, 25)), subject("agri", m(60, 25), m(60, 25), "FOURTH")], W, DEFAULT_SCALE);
    expect([r.gpa, r.uncapped]).toEqual([5, 8]);
  });

  it("no marks in any exam → missing and F", () => {
    const r = weightedGpa([subject("ban", { split: S70, marks: null }, { split: S70, marks: null })], W, DEFAULT_SCALE);
    expect([r.subjects[0].missing, r.subjects[0].letter, r.passed]).toEqual([true, "F", false]);
  });
});
