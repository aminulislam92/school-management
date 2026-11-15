import { describe, expect, it } from "vitest";
import { checkElectives, ruleFor } from "./electives";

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
