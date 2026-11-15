import { describe, expect, it } from "vitest";
import { PREVIEW, stepOfField } from "./steps";

describe("admission form steps", () => {
  it("each box's error opens its own step", () => {
    expect(["enrollment.roll", "enrollment.electiveSubjectIds"].map(stepOfField)).toEqual([0, 0]);
    expect(["student.nameBn", "student.dateOfBirth", "student.previousSchool", "photo"].map(stepOfField)).toEqual([1, 1, 1, 1]);
    expect(["student.fatherPhone", "student.motherNid", "guardianWho", "guardians", "other.name", "extra.phone"].map(stepOfField)).toEqual([2, 2, 2, 2, 2, 2]);
    expect(["student.present.union", "student.permanent.division", "student.presentAddress", "student.sameAddress"].map(stepOfField)).toEqual([3, 3, 3, 3]);
    expect(stepOfField("form")).toBe(PREVIEW);
  });
});
