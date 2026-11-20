import { describe, expect, it } from "vitest";
import { countsFor, isCompulsory, normalRules, readSits, snapshotSits, withCounts } from "./exam-rules";

describe("normalRules", () => {
  it("only REQUIRED marks can count; other kinds are normal subjects", () => {
    expect(normalRules("COMPULSORY", { marksMode: "OPTIONAL", countsInResult: true, inRoutine: false })).toEqual({ marksMode: "OPTIONAL", countsInResult: false, inRoutine: false });
    expect(normalRules("COMPULSORY", { marksMode: "NONE", countsInResult: true, inRoutine: true })).toEqual({ marksMode: "NONE", countsInResult: false, inRoutine: true });
    expect(normalRules("COMPULSORY", { marksMode: "REQUIRED", countsInResult: false, inRoutine: false })).toEqual({ marksMode: "REQUIRED", countsInResult: false, inRoutine: false });
    expect(normalRules("OPTIONAL", { marksMode: "NONE", countsInResult: false, inRoutine: false })).toEqual({ marksMode: "REQUIRED", countsInResult: true, inRoutine: false });
  });
});

describe("sits", () => {
  const rows = snapshotSits([
    { type: "COMPULSORY", groupId: 1, countsInResult: true },
    { type: "COMPULSORY", groupId: 2, countsInResult: false },
    { type: "COMPULSORY", groupId: 3, countsInResult: true, marksMode: "OPTIONAL" },
  ]);
  it("copies the setup rows (an optional-marks row never counts)", () => {
    expect(rows).toEqual([{ type: "COMPULSORY", groupId: 1, counts: true }, { type: "COMPULSORY", groupId: 2, counts: false }, { type: "COMPULSORY", groupId: 3, counts: false }]);
  });
  it("reads a stored copy back; anything else is an older row", () => {
    expect(readSits(JSON.parse(JSON.stringify(rows)))).toEqual(rows);
    expect(readSits(null)).toBeNull();
    expect(readSits([{ type: "X", groupId: null }])).toBeNull();
    expect(readSits([])).toEqual([]);
  });
  it("counts per group; a subject outside the setup counts", () => {
    expect(countsFor(rows, 1)).toBe(true);
    expect(countsFor(rows, 2)).toBe(false);
    expect(countsFor([], 5)).toBe(true);
  });
  it("the exam's switch moves every compulsory row", () => {
    expect(withCounts(rows, false, "REQUIRED").every((r) => !r.counts)).toBe(true);
    expect(withCounts(rows, true, "OPTIONAL").every((r) => !r.counts)).toBe(true);
    expect(withCounts([{ type: "RELIGION", groupId: null, counts: true }], false, "REQUIRED")[0].counts).toBe(true);
    expect([isCompulsory(rows), isCompulsory([]), isCompulsory([{ type: "OPTIONAL", groupId: null, counts: true }])]).toEqual([true, false, false]);
  });
});
