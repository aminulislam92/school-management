import { describe, expect, it } from "vitest";
import { boardClassOf, candidateFee, candidateWarnings, nextIrregularRoll } from "./board";

const classes = [
  { id: 1, level: "PRIMARY" as const, order: 5 },
  { id: 9, level: "SECONDARY" as const, order: 9 },
  { id: 10, level: "SECONDARY" as const, order: 10 },
  { id: 11, level: "HIGHER_SECONDARY" as const, order: 11 },
  { id: 12, level: "HIGHER_SECONDARY" as const, order: 12 },
];
const base = { kind: "FAILED" as const, examYear: 2027, prevYear: 2026, allSubjects: false, subjectIds: [101, 102], fourthId: 126, regNo: "1234567890" };

describe("board candidates", () => {
  it("SSC from class 10, HSC from class 12; a school without a college has no HSC class", () => {
    expect(boardClassOf("SSC", classes)?.id).toBe(10);
    expect(boardClassOf("HSC", classes)?.id).toBe(12);
    expect(boardClassOf("HSC", classes.slice(0, 3))).toBeNull();
  });

  it("failed last year: up to 4 subjects; two years ago: 3; older: 1", () => {
    expect(candidateWarnings(base)).toEqual([]);
    expect(candidateWarnings({ ...base, subjectIds: [1, 2, 3, 4, 5] })).toEqual([{ code: "tooManySubjects", max: 4 }]);
    expect(candidateWarnings({ ...base, prevYear: 2025, subjectIds: [1, 2, 3, 4] })).toEqual([{ code: "tooManySubjects", max: 3 }]);
    expect(candidateWarnings({ ...base, prevYear: 2024, subjectIds: [1, 2] })).toEqual([{ code: "tooManySubjects", max: 1 }]);
    expect(candidateWarnings({ ...base, subjectIds: [] })).toEqual([{ code: "noSubjects" }]);
    expect(candidateWarnings({ ...base, prevYear: null })).toEqual([{ code: "prevYear" }]);
    expect(candidateWarnings({ ...base, prevYear: 2027 })).toEqual([{ code: "prevYear" }]);
  });

  it("the 4th subject isn't sat in a partial form; all subjects is always fine", () => {
    expect(candidateWarnings({ ...base, subjectIds: [101, 126] })).toEqual([{ code: "fourthInPartial" }]);
    expect(candidateWarnings({ ...base, allSubjects: true, subjectIds: [] })).toEqual([]);
  });

  it("improvement only the year after; no registration number is noted", () => {
    expect(candidateWarnings({ ...base, kind: "IMPROVEMENT", allSubjects: true, prevYear: 2025 })).toEqual([{ code: "improvementYear" }]);
    expect(candidateWarnings({ ...base, kind: "NOT_SAT", allSubjects: true, prevYear: null, regNo: null })).toEqual([{ code: "noRegNo" }]);
  });

  it("the fee: the amount, plus per subject for a partial candidate", () => {
    expect(candidateFee({ amount: "1500.00", perSubject: "250.50" }, false, 3)).toBe("2251.50");
    expect(candidateFee({ amount: "1500.00", perSubject: "250.50" }, true, 3)).toBe("1500.00");
    expect(candidateFee(null, false, 2)).toBe("0.00");
  });

  it("irregular rolls start at 901, skipping used ones", () => {
    expect(nextIrregularRoll([1, 2, 3])).toBe(901);
    expect(nextIrregularRoll([901, 902, 904])).toBe(903);
  });
});
