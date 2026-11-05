import { describe, expect, it } from "vitest";
import { allowedActions, checkPlan, defaultAction, proposeRolls, type RollRow } from "./promotion";

describe("what happens to a student", () => {
  it("passed or no result → promote; failed → detain; end of a stage → graduate", () => {
    expect(defaultAction({ passed: true, merit: 1 }, "next")).toBe("PROMOTE");
    expect(defaultAction(null, "next")).toBe("PROMOTE");
    expect(defaultAction({ passed: false, merit: 9 }, "next")).toBe("DETAIN");
    expect(defaultAction({ passed: true, merit: 1 }, "stageEnd")).toBe("GRADUATE");
    expect(defaultAction({ passed: false, merit: 9 }, "last")).toBe("DETAIN");
    expect(allowedActions("next")).not.toContain("GRADUATE");
    expect(allowedActions("last")).not.toContain("PROMOTE");
    expect(allowedActions("stageEnd")).toEqual(["GRADUATE", "PROMOTE", "DETAIN"]);
  });
});

const row = (key: number, action: RollRow["action"], section: string, oldSection: string, oldRoll: number, merit: number | null): RollRow => ({ key, action, section, oldSection, oldRoll, merit });
const none = { promote: new Map(), detain: new Map() };

describe("proposed rolls", () => {
  const rows = [row(1, "PROMOTE", "A", "A", 1, 3), row(2, "PROMOTE", "A", "A", 2, 1), row(3, "PROMOTE", "B", "B", 1, 2), row(4, "PROMOTE", "B", "B", 2, 4), row(5, "DETAIN", "A", "A", 3, 5), row(6, "GRADUATE", "A", "A", 4, null)];
  it("by merit inside each section", () => {
    expect(Object.fromEntries(proposeRolls(rows, "section", none))).toEqual({ 2: 1, 1: 2, 3: 1, 4: 2, 5: 1 });
  });
  it("by class merit, whatever the section", () => {
    expect(Object.fromEntries(proposeRolls(rows, "class", none))).toEqual({ 2: 1, 3: 2, 1: 3, 4: 4, 5: 1 });
  });
  it("skips rolls already taken next session; detained go after the highest", () => {
    const taken = { promote: new Map([["A", new Set([1, 2])]]), detain: new Map([["A", new Set([1, 2, 7])]]) };
    const m = proposeRolls(rows, "section", taken);
    expect([m.get(2), m.get(1), m.get(5)]).toEqual([3, 4, 8]);
  });
  it("no result: old section, then old roll", () => {
    const m = proposeRolls([row(1, "PROMOTE", "A", "B", 1, null), row(2, "PROMOTE", "A", "A", 5, null)], "section", none);
    expect([m.get(2), m.get(1)]).toEqual([1, 2]);
  });
});

describe("checking the plan", () => {
  it("needs a section and a roll (not for graduates); no roll twice in one section", () => {
    const e = checkPlan([
      { key: 1, action: "PROMOTE", sectionId: 5, roll: 1 },
      { key: 2, action: "PROMOTE", sectionId: 5, roll: 1 },
      { key: 3, action: "PROMOTE", sectionId: 6, roll: 1 },
      { key: 4, action: "DETAIN", sectionId: null, roll: 2 },
      { key: 5, action: "PROMOTE", sectionId: 6, roll: 0 },
      { key: 6, action: "GRADUATE", sectionId: null, roll: null },
    ]);
    expect(Object.fromEntries(e)).toEqual({ 1: "rollTwice", 2: "rollTwice", 4: "section", 5: "roll" });
  });
});
