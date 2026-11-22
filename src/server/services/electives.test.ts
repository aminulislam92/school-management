import { describe, expect, it } from "vitest";
import { canTick, checkElectives, fourthChoices, neededFor, ruleFor } from "./electives";

// class 9 Science: Higher Math 126, Biology 138 (main or 4th), Agriculture 134, Home Science 151 (4th only)
const SCIENCE = [{ id: 126, fourthOnly: false }, { id: 138, fourthOnly: false }, { id: 134, fourthOnly: true }, { id: 151, fourthOnly: true }];
const rule = { pick: 2, fourthRequired: true };

describe("electives and the 4th subject", () => {
  it("Science: one of Higher Math / Biology as main, any other as 4th", () => {
    expect(checkElectives([126, 138], 138, SCIENCE, rule)).toBeNull();
    expect(checkElectives([138, 126], 126, SCIENCE, rule)).toBeNull();
    expect(checkElectives([138, 134], 134, SCIENCE, rule)).toBeNull();
    expect(checkElectives([126, 151], 151, SCIENCE, rule)).toBeNull();
  });
  it("Agriculture and Home Science can't be main subjects", () => {
    expect(checkElectives([134, 151], 151, SCIENCE, rule)).toEqual({ field: "fourth", code: "fourthOnly", subjectId: 134 });
    expect(checkElectives([126, 134], 126, SCIENCE, rule)).toEqual({ field: "fourth", code: "fourthOnly", subjectId: 134 });
  });
  it("how many, and the 4th required", () => {
    expect(checkElectives([126], 126, SCIENCE, rule)).toEqual({ field: "electives", code: "electiveCount", n: 2 });
    expect(checkElectives([126, 138, 134], 134, SCIENCE, rule)).toEqual({ field: "electives", code: "electiveCount", n: 2 });
    expect(checkElectives([126, 138], null, SCIENCE, rule)).toEqual({ field: "fourth", code: "fourthRequired" });
    expect(checkElectives([126, 138], 109, SCIENCE, rule)).toEqual({ field: "fourth", code: "fourthNotTaken" });
  });
  it("a school where Agriculture as the 4th means Biology stays (and Higher Math goes)", () => {
    const school = SCIENCE.map((o) => (o.id === 134 ? { ...o, needs: 138 } : o));
    expect(checkElectives([138, 134], 134, school, rule)).toBeNull();
    expect(checkElectives([126, 134], 134, school, rule)).toEqual({ field: "electives", code: "fourthNeeds", subjectId: 138 });
    expect(checkElectives([126, 151], 151, school, rule)).toBeNull(); // Home Science names nobody
    expect(checkElectives([126, 138], 138, school, rule)).toBeNull(); // the rule is only about Agriculture as the 4th
  });
  it("no rule: free choice, but a 4th-only subject is still only a 4th", () => {
    expect(checkElectives([], null, SCIENCE, null)).toBeNull();
    expect(checkElectives([126, 138, 134], 134, SCIENCE, null)).toBeNull();
    expect(checkElectives([134], null, SCIENCE, null)).toEqual({ field: "fourth", code: "fourthOnly", subjectId: 134 });
  });
  it("the group's rule, else the class's", () => {
    const rules = [{ groupId: null, pick: 1 }, { groupId: 7, pick: 2 }];
    expect(ruleFor(rules, 7)?.pick).toBe(2);
    expect(ruleFor(rules, 8)?.pick).toBe(1);
    expect(ruleFor(rules, null)?.pick).toBe(1);
    expect(ruleFor([], 7)).toBeNull();
  });
});

describe("the form's live limits", () => {
  // Agriculture and Home Science: 4th only, and then Biology must be a main subject
  const school = SCIENCE.map((o) => (o.fourthOnly ? { ...o, needs: 138 } : o));
  const tickable = (chosen: number[]) => school.map((o) => o.id).filter((id) => !chosen.includes(id) && canTick(chosen, id, school, rule));

  it("never more than the rule's number", () => {
    expect(tickable([126, 138])).toEqual([]);
    expect(canTick([126, 138], 134, SCIENCE, rule)).toBe(false);
  });

  it("Higher Math first: only Biology can come in (Agriculture/Home Science would need Biology too)", () => {
    expect(tickable([126])).toEqual([138]);
  });

  it("Agriculture or Home Science first: only Biology; nothing ticked: all four still possible", () => {
    expect(tickable([134])).toEqual([138]);
    expect(tickable([151])).toEqual([138]);
    expect(tickable([])).toEqual([126, 138, 134, 151]);
  });

  it("which can be the 4th", () => {
    expect(fourthChoices([126, 138], school)).toEqual([126, 138]); // Biology main + Higher Math 4th, or the other way
    expect(fourthChoices([138, 134], school)).toEqual([134]); // Agriculture can only be the 4th
    expect(fourthChoices([126, 134], school)).toEqual([]); // no Biology: no way
  });

  it("without a rule: any number, but two 4th-only subjects can't both be in", () => {
    expect(canTick([126, 138], 134, SCIENCE, null)).toBe(true);
    expect(canTick([134], 151, SCIENCE, null)).toBe(false);
  });
});

describe("the board's rule when the school named none", () => {
  const alongside = [{ id: 1, code: "126" }, { id: 2, code: "138" }, { id: 3, code: "134" }, { id: 4, code: "151" }];
  it("Agriculture / Home Science (4th only) → Biology; the school's own choice wins; nothing else changes", () => {
    expect(neededFor(null, "134", true, alongside)).toBe(2);
    expect(neededFor(null, "151", true, alongside)).toBe(2);
    expect(neededFor(1, "151", true, alongside)).toBe(1);
    expect(neededFor(null, "134", false, alongside)).toBeNull(); // not 4th-only: no rule
    expect(neededFor(null, "126", true, alongside)).toBeNull();
    expect(neededFor(null, "134", true, alongside.filter((o) => o.code !== "138"))).toBeNull(); // no Biology offered
  });
});

describe("a partner that isn't offered to this student", () => {
  // Business Studies: Agriculture / Home Science offered to every group, 4th only, "needs Biology" —
  // but Biology (138) is a Science subject, so it isn't in this student's list
  const business = [{ id: 134, fourthOnly: true, needs: 138 }, { id: 151, fourthOnly: true, needs: 138 }];
  const one = { pick: 1, fourthRequired: true };
  it("doesn't count: either can be taken alone as the 4th", () => {
    expect(canTick([], 134, business, one)).toBe(true);
    expect(canTick([], 151, business, one)).toBe(true);
    expect(canTick([134], 151, business, one)).toBe(false); // only one
    expect(fourthChoices([134], business)).toEqual([134]);
    expect(checkElectives([134], 134, business, one)).toBeNull();
  });
});
