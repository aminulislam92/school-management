// T4.5: real cases for the GPA rules (services/gpa.ts), one row each. If a rule changes,
// the row that breaks says which school situation is affected.
// Unless said otherwise a subject is 100 marks: 70 creative (pass 23) + 30 MCQ (pass 10).
import { describe, expect, it } from "vitest";
import { DEFAULT_SCALE, gpaResult, subjectResult, type GradeBand, type PaperInput, type SubjectInput } from "./gpa";

const S70 = { writtenFull: 70, writtenPass: 23, mcqFull: 30, mcqPass: 10, practicalFull: 0, practicalPass: 0 };
const S100 = { writtenFull: 100, writtenPass: 33, mcqFull: 0, mcqPass: 0, practicalFull: 0, practicalPass: 0 };
const SCI = { writtenFull: 50, writtenPass: 17, mcqFull: 25, mcqPass: 8, practicalFull: 25, practicalPass: 8 };
const p = (written: number, mcq: number | null = null, practical: number | null = null, split = S70): PaperInput => ({ split, marks: { written, mcq, practical, absent: false } });
const c = (key: string, ...papers: PaperInput[]): SubjectInput => ({ key, kind: "COMPULSORY", papers });
const fourth = (key: string, ...papers: PaperInput[]): SubjectInput => ({ key, kind: "FOURTH", papers });
const aPlus = (k: string) => c(k, p(60, 25)); // 85 → A+ 5
const anA = (k: string) => c(k, p(55, 20)); // 75 → A 4
const absent: PaperInput = { split: S70, marks: { written: null, mcq: null, practical: null, absent: true } };
const missing: PaperInput = { split: S70, marks: null };

type Case = { name: string; subjects: SubjectInput[]; scale?: readonly GradeBand[]; gpa: number | null; letter: string | null; passed: boolean; uncapped?: number };

const CASES: Case[] = [
  { name: "1. every subject A+", subjects: ["ban", "eng", "math", "sci", "rel"].map(aPlus), gpa: 5, letter: "A+", passed: true },
  { name: "2. one subject F on total", subjects: [aPlus("ban"), aPlus("eng"), c("math", p(20, 10))], gpa: 0, letter: "F", passed: false },
  { name: "3. failed only in MCQ (good total)", subjects: [aPlus("ban"), c("math", p(65, 9))], gpa: 0, letter: "F", passed: false },
  { name: "4. failed only in creative, full MCQ", subjects: [aPlus("ban"), c("math", p(22, 30))], gpa: 0, letter: "F", passed: false },
  { name: "5. failed only in practical", subjects: [aPlus("ban"), c("phy", p(45, 20, 7, SCI))], gpa: 0, letter: "F", passed: false },
  { name: "6. 4th subject F changes nothing", subjects: [anA("a"), anA("b"), anA("c"), fourth("agri", p(10, 5))], gpa: 4, letter: "A", passed: true },
  { name: "7. 4th subject A+ pushes past 5 → capped at 5.00", subjects: [aPlus("a"), aPlus("b"), aPlus("c"), fourth("agri", p(60, 25))], gpa: 5, letter: "A+", passed: true, uncapped: 6 },
  { name: "8. 4th subject B adds 1", subjects: [anA("a"), anA("b"), anA("c"), fourth("agri", p(40, 15))], gpa: 4.33, letter: "A", passed: true },
  { name: "9. 4th subject C adds nothing", subjects: [anA("a"), anA("b"), anA("c"), fourth("agri", p(30, 12))], gpa: 4, letter: "A", passed: true },
  { name: "10. two papers: added before the pass check (69 ÷ 200 = 34.5% → D)", subjects: [c("bangla", p(25, 15), p(21, 8))], gpa: 1, letter: "D", passed: true },
  { name: "11. two papers: MCQ low in one paper, enough together", subjects: [c("bangla", p(40, 8), p(40, 14))], gpa: 3, letter: "B", passed: true },
  { name: "12. two papers: creative together below pass → F", subjects: [c("bangla", p(20, 25), p(20, 25))], gpa: 0, letter: "F", passed: false },
  { name: "13. exactly 33% → D, passes", subjects: [c("math", p(23, 10))], gpa: 1, letter: "D", passed: true },
  { name: "14. 32.99 of a 100-mark written subject → F", subjects: [c("ict", p(32.99, null, null, S100))], gpa: 0, letter: "F", passed: false },
  { name: "15. 79.99 → A, 80 → A+ (decimal marks)", subjects: [c("a", p(69.99, 10)), c("b", p(70, 10))], gpa: 4.5, letter: "A", passed: true },
  { name: "16. absent in a compulsory subject → fail", subjects: [aPlus("a"), c("b", absent)], gpa: 0, letter: "F", passed: false },
  { name: "17. marks not entered → fail (and flagged missing)", subjects: [aPlus("a"), c("b", missing)], gpa: 0, letter: "F", passed: false },
  {
    name: "18. the school's own scale (A+ from 90)",
    subjects: [aPlus("a")],
    scale: [
      { minPercent: 90, maxPercent: 100, letter: "A+", point: 5, isFail: false },
      { minPercent: 75, maxPercent: 89.99, letter: "A", point: 4, isFail: false },
      { minPercent: 33, maxPercent: 74.99, letter: "D", point: 1, isFail: false },
      { minPercent: 0, maxPercent: 32.99, letter: "F", point: 0, isFail: true },
    ],
    gpa: 4, letter: "A", passed: true,
  },
  { name: "19. six compulsory (college), no 4th: 24.5 ÷ 6 = 4.08", subjects: [aPlus("a"), anA("b"), anA("c"), c("d", p(45, 20)), c("e", p(40, 15)), aPlus("f")], gpa: 4.08, letter: "A", passed: true },
  { name: "20. same with a 4th subject A: (24.5 + 2) ÷ 6 = 4.42", subjects: [aPlus("a"), anA("b"), anA("c"), c("d", p(45, 20)), c("e", p(40, 15)), aPlus("f"), fourth("bio", p(55, 20))], gpa: 4.42, letter: "A", passed: true },
  { name: "21. 5 + 5 + 3.5 ÷ 3 = 4.50 → A", subjects: [aPlus("a"), aPlus("b"), c("c", p(45, 20))], gpa: 4.5, letter: "A", passed: true },
  { name: "22. comment-only class (no scale): no GPA, still pass/fail on marks", subjects: [aPlus("a")], scale: [], gpa: null, letter: null, passed: true },
];

describe("GPA cases", () => {
  it.each(CASES.map((x) => [x.name, x] as const))("%s", (_name, x) => {
    const r = gpaResult(x.subjects, x.scale ?? DEFAULT_SCALE);
    expect({ gpa: r.gpa, letter: r.letter, passed: r.passed }).toEqual({ gpa: x.gpa, letter: x.letter, passed: x.passed });
    if (x.uncapped !== undefined) expect(r.uncapped).toBe(x.uncapped);
  });

  it("why a subject is F is kept for the marksheet", () => {
    expect(subjectResult(c("phy", p(45, 20, 7, SCI)), DEFAULT_SCALE)).toMatchObject({ obtained: 72, percent: 72, letter: "F", failedParts: ["practical"] });
    expect(subjectResult(c("b", missing), DEFAULT_SCALE)).toMatchObject({ missing: true, absent: false });
    expect(subjectResult(c("b", absent), DEFAULT_SCALE)).toMatchObject({ missing: false, absent: true });
  });

  it("totals for the merit list count every subject (4th included)", () => {
    const r = gpaResult([aPlus("a"), anA("b"), fourth("agri", p(40, 15))], DEFAULT_SCALE);
    expect([r.totalMarks, r.fullMarks]).toEqual([215, 300]);
  });
});
