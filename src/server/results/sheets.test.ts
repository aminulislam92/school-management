import { describe, expect, it } from "vitest";
import type { BatchDetail } from "./review";
import { failedList, meritList, tabulation } from "./sheets";

type Result = BatchDetail["results"][number];
const sub = (key: string, code: string, over: Record<string, unknown> = {}) => ({
  key, code, nameBn: `ব-${code}`, nameEn: `S-${code}`, kind: "COMPULSORY", obtained: 80, full: 100, percent: 80, letter: "A+", point: 5,
  failed: false, failedParts: [], absent: false, missing: false, ...over,
});
const result = (id: number, section: string, roll: number, merit: number, passed: boolean, subjects: ReturnType<typeof sub>[]): Result =>
  ({
    id, gpa: passed ? 4.5 : 0, letterGrade: passed ? "A" : "F", isPassed: passed, totalMarks: 300 - merit, failedSubjects: subjects.filter((s) => s.failed).length, meritPosition: merit,
    details: { graded: true, uncapped: null, fullMarks: 300, sectionPosition: merit, subjects },
    enrollment: { id, roll, section: { id: section === "A" ? 1 : 2, name: section }, student: { id, studentCode: `2026-000${id}`, nameBn: `ছাত্র ${id}`, nameEn: `S${id}` } },
  }) as unknown as Result;

const results = [
  result(1, "B", 1, 1, true, [sub("1", "101"), sub("2", "109")]),
  result(2, "A", 2, 3, false, [sub("1", "101", { failed: true, letter: "F", absent: true }), sub("2", "109"), sub("3", "111", { kind: "FOURTH" })]),
  result(3, "A", 1, 2, true, [sub("1", "101"), sub("4", "112")]),
  result(4, "A", 3, 4, false, [sub("1", "101", { failed: true, letter: "F" }), sub("2", "109", { failed: true, letter: "F", missing: true })]),
];

describe("result sheets", () => {
  it("tabulation: every subject anyone has, rows by section then roll, blank where not taken", () => {
    const t = tabulation(results);
    expect(t.subjects.map((s) => s.code)).toEqual(["101", "109", "111", "112"]);
    expect(t.rows.map((r) => [r.section, r.roll])).toEqual([["A", 1], ["A", 2], ["A", 3], ["B", 1]]);
    const two = t.rows[1];
    expect(two.cells.map((c) => c && [c.letter, c.absent, c.fourth])).toEqual([["F", true, false], ["A+", false, false], ["A+", false, true], null]);
  });

  it("merit list: only those who passed, by merit position", () => {
    expect(meritList(results).map((r) => [r.studentCode, r.merit])).toEqual([["2026-0001", 1], ["2026-0003", 2]]);
  });

  it("failed list: by section and roll, with the failed subjects", () => {
    expect(failedList(results).map((r) => [r.roll, r.subjects.map((s) => [s.code, s.absent, s.missing])])).toEqual([
      [2, [["101", true, false]]],
      [3, [["101", false, false], ["109", false, true]]],
    ]);
  });

  it("a subject the school doesn't count (T4.21): marked in the header, never in the failed list", () => {
    const withPe = [result(5, "A", 4, 5, false, [sub("1", "101", { failed: true, letter: "F" }), sub("9", "156", { kind: "EXTRA", failed: true, letter: "F" })])];
    expect(tabulation(withPe).subjects.map((x) => [x.code, x.extra])).toEqual([["101", false], ["156", true]]);
    expect(failedList(withPe)[0].subjects.map((x) => x.code)).toEqual(["101"]);
  });
});
