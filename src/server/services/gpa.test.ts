import { describe, expect, it } from "vitest";
import { DEFAULT_SCALE, gpaResult, paperMarks, gradeFor, letterForGpa, subjectResult, type PaperInput, type SubjectInput } from "./gpa";

const S = DEFAULT_SCALE;
// 70 creative (pass 23) + 30 MCQ (pass 10)
const split70_30 = { writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 };
const paper = (written: number | null, mcq: number | null, split = split70_30): PaperInput => ({ split, marks: written === null && mcq === null ? null : { written, mcq, practical: null, absent: false } });
const subj = (key: string, papers: PaperInput[], kind: SubjectInput["kind"] = "COMPULSORY"): SubjectInput => ({ key, kind, papers });

describe("the grade of a percent", () => {
  it("default scale bands, edges included", () => {
    expect([100, 80, 79.99, 70, 69.5, 60, 50, 40, 33, 32.99, 0].map((p) => gradeFor(p, S)?.letter)).toEqual(["A+", "A+", "A", "A", "A-", "A-", "B", "C", "D", "F", "F"]);
    expect(gradeFor(50, [])).toBeNull();
  });

  it("the letter of a GPA", () => {
    expect([5, 4.99, 4, 3.75, 3.5, 3, 2.1, 1, 0].map((g) => letterForGpa(g, S))).toEqual(["A+", "A", "A", "A-", "A-", "B", "C", "D", "F"]);
  });
});

describe("one subject", () => {
  it("marks added up; percent picks the grade", () => {
    expect(subjectResult(subj("ban", [paper(60, 25)]), S)).toMatchObject({ obtained: 85, full: 100, percent: 85, letter: "A+", point: 5, failed: false });
    expect(subjectResult(subj("math", [paper(45.5, 20)]), S)).toMatchObject({ obtained: 65.5, percent: 65.5, letter: "A-", point: 3.5 });
  });

  it("below the pass mark in one part → F, even with a good total", () => {
    expect(subjectResult(subj("sci", [paper(68, 9)]), S)).toMatchObject({ obtained: 77, letter: "F", point: 0, failed: true, failedParts: ["mcq"] });
  });

  it("two papers: parts of both papers are added before checking the pass mark", () => {
    // written 20 + 30 = 50 ≥ 23+23; MCQ 12 + 12 = 24 ≥ 20 → pass; 74/200 = 37% → D
    const r = subjectResult(subj("bangla", [paper(20, 12), paper(30, 12)]), S);
    expect(r).toMatchObject({ obtained: 74, full: 200, percent: 37, letter: "D", failed: false });
  });

  it("one paper on its own (a two-paper subject's marksheet row)", () => {
    expect(paperMarks(paper(50.5, 24))).toEqual({ obtained: 74.5, full: 100, absent: false, missing: false, parts: { written: { obtained: 50.5, full: 70 }, mcq: { obtained: 24, full: 30 } } });
    expect(paperMarks(paper(null, null))).toMatchObject({ missing: true, obtained: 0 });
  });

  it("keeps each part's marks for the marksheet (both papers added); a part the subject doesn't have is left out", () => {
    const r = subjectResult(subj("bangla", [paper(20, 12), paper(30.5, 12)]), S);
    expect(r.parts).toEqual({ written: { obtained: 50.5, full: 140 }, mcq: { obtained: 24, full: 60 } });
  });

  it("absent or no marks → F", () => {
    expect(subjectResult(subj("x", [{ split: split70_30, marks: { written: null, mcq: null, practical: null, absent: true } }]), S)).toMatchObject({ letter: "F", absent: true, failed: true });
    expect(subjectResult(subj("x", [paper(null, null)]), S)).toMatchObject({ letter: "F", missing: true, failed: true });
  });
});

describe("GPA", () => {
  it("all compulsory: points ÷ subjects, two decimals", () => {
    const r = gpaResult([subj("a", [paper(60, 25)]), subj("b", [paper(55, 20)]), subj("c", [paper(45, 20)])], S); // A+ 5, A 4, A- 3.5
    expect([r.gpa, r.letter, r.passed, r.totalMarks, r.fullMarks]).toEqual([4.17, "A", true, 225, 300]);
  });

  it("any compulsory F → 0.00 failed", () => {
    const r = gpaResult([subj("a", [paper(60, 25)]), subj("b", [paper(68, 9)])], S);
    expect([r.gpa, r.letter, r.passed, r.failedCount]).toEqual([0, "F", false, 1]);
  });

  it("the 4th subject adds what is above 2 and can't push past 5.00; its F changes nothing", () => {
    const four = [subj("a", [paper(60, 25)]), subj("b", [paper(60, 25)]), subj("c", [paper(55, 20)])]; // 5, 5, 4 = 14 / 3 = 4.67
    expect(gpaResult(four, S).gpa).toBe(4.67);
    const withA = gpaResult([...four, subj("agri", [paper(60, 25)], "FOURTH")], S); // +3 → 17 / 3 = 5.67 → 5.00
    expect([withA.gpa, withA.uncapped, withA.letter]).toEqual([5, 5.67, "A+"]);
    const withF = gpaResult([...four, subj("agri", [paper(10, 2)], "FOURTH")], S);
    expect([withF.gpa, withF.passed]).toEqual([4.67, true]);
    const withC = gpaResult([...four, subj("agri", [paper(30, 12)], "FOURTH")], S); // 42% C 2 → +0
    expect(withC.gpa).toBe(4.67);
  });

  it("a comment-only class (empty scale): no GPA", () => {
    expect(gpaResult([subj("a", [paper(60, 25)])], []).gpa).toBeNull();
  });
});

describe("rounding fractional marks (the school's choice)", () => {
  // 70 written (pass 23) + 30 MCQ (pass 10)
  it("NONE keeps them as they are: 79.5% stays A", () => {
    expect(subjectResult(subj("a", [paper(59.5, 20)]), S)).toMatchObject({ obtained: 79.5, letter: "A" });
  });
  it("HALF_UP: .5 and above go up, below .5 down — per part, before the pass check", () => {
    expect(subjectResult(subj("a", [paper(59.5, 20)]), S, "HALF_UP")).toMatchObject({ obtained: 80, letter: "A+" });
    expect(subjectResult(subj("a", [paper(59.4, 20)]), S, "HALF_UP")).toMatchObject({ obtained: 79, letter: "A" });
    expect(subjectResult(subj("a", [paper(22.5, 25)]), S, "HALF_UP")).toMatchObject({ obtained: 48, failed: false }); // 22.5 → 23 = pass mark
    expect(subjectResult(subj("a", [paper(22.5, 25)]), S)).toMatchObject({ failed: true, failedParts: ["written"] });
  });
  it("UP: any fraction goes up; two papers are added first, then made whole", () => {
    expect(subjectResult(subj("a", [paper(22.1, 25)]), S, "UP")).toMatchObject({ obtained: 48, failed: false });
    // written 10.25 + 12.25 = 22.5 → 23; MCQ 5.5 + 5 = 10.5 → 11
    expect(subjectResult(subj("b", [paper(10.25, 5.5), paper(12.25, 5)]), S, "UP")).toMatchObject({ obtained: 34 });
    expect(subjectResult(subj("b", [paper(10.25, 5.5), paper(12.25, 5)]), S, "HALF_UP")).toMatchObject({ obtained: 34 });
  });
  it("whole marks never change; the GPA follows the rounded grades", () => {
    expect(subjectResult(subj("a", [paper(60, 25)]), S, "UP")).toMatchObject({ obtained: 85 });
    expect(gpaResult([subj("a", [paper(59.5, 20)])], S, "HALF_UP")).toMatchObject({ gpa: 5, letter: "A+" });
    expect(gpaResult([subj("a", [paper(59.5, 20)])], S)).toMatchObject({ gpa: 4, letter: "A" });
  });
});

describe("a subject the school doesn't count (EXTRA, T4.21)", () => {
  const all = (extra: SubjectInput) => gpaResult([subj("ban", [paper(60, 25)]), subj("eng", [paper(50, 20)]), extra], S);
  it("gets its own grade, F included", () => {
    const r = all(subj("pe", [paper(10, 5)], "EXTRA"));
    expect(r.subjects[2]).toMatchObject({ kind: "EXTRA", letter: "F", failed: true });
  });
  it("an F there doesn't fail the student; a good grade doesn't lift the GPA", () => {
    expect(all(subj("pe", [paper(10, 5)], "EXTRA"))).toMatchObject({ passed: true, failedCount: 0, gpa: 4.5 });
    expect(all(subj("pe", [paper(70, 30)], "EXTRA"))).toMatchObject({ gpa: 4.5 }); // (5 + 4) / 2, not / 3
  });
  it("its marks stay out of the total (merit)", () => {
    expect(all(subj("pe", [paper(70, 30)], "EXTRA"))).toMatchObject({ totalMarks: 155, fullMarks: 200 });
  });
  it("counted again (COMPULSORY), the same marks fail the student", () => {
    expect(all(subj("pe", [paper(10, 5)]))).toMatchObject({ passed: false, gpa: 0, failedCount: 1, totalMarks: 170 });
  });
});
