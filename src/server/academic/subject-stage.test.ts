import { describe, expect, it } from "vitest";
import { clashingStages, fitsLevel, pickByCode, stagesOverlap } from "./subject-schema";

describe("subject stages", () => {
  it("a code is shared only between different stages", () => {
    expect(stagesOverlap("SECONDARY", "HIGHER_SECONDARY")).toBe(false);
    expect(stagesOverlap("SECONDARY", "SECONDARY")).toBe(true);
    expect(stagesOverlap("ALL", "PRIMARY")).toBe(true);
    expect(stagesOverlap("HIGHER_SECONDARY", "ALL")).toBe(true);
    expect(clashingStages("PRIMARY")).toEqual(["ALL", "PRIMARY"]);
    expect(clashingStages("ALL")).toEqual(["ALL", "PRE_PRIMARY", "PRIMARY", "SECONDARY", "HIGHER_SECONDARY"]);
  });

  it("a class takes its own stage's subjects and ALL", () => {
    expect(fitsLevel("ALL", "PRE_PRIMARY")).toBe(true);
    expect(fitsLevel("SECONDARY", "SECONDARY")).toBe(true);
    expect(fitsLevel("HIGHER_SECONDARY", "SECONDARY")).toBe(false);
  });

  it("a code means the subject of the class's stage", () => {
    const subjects = [
      { id: 1, code: "109", stage: "SECONDARY" as const },
      { id: 2, code: "109+110", stage: "HIGHER_SECONDARY" as const },
      { id: 3, code: "109", stage: "HIGHER_SECONDARY" as const },
      { id: 4, code: "101", stage: "ALL" as const },
      { id: 5, code: "275", stage: "HIGHER_SECONDARY" as const },
    ];
    expect(pickByCode(subjects, "109", "SECONDARY")).toMatchObject({ id: 1 });
    expect(pickByCode(subjects, "109", "HIGHER_SECONDARY")).toMatchObject({ id: 3 });
    expect(pickByCode(subjects, "101", "PRIMARY")).toMatchObject({ id: 4 });
    expect(pickByCode(subjects, "275", "SECONDARY")).toBe("wrongStage");
    expect(pickByCode(subjects, "999", "SECONDARY")).toBeNull();
  });
});
