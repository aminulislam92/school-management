import { describe, expect, it } from "vitest";
import { planExamDates, schoolDays } from "./exam-dates";

// 2026-11-29 is a Sunday; Fridays off, and 16 December
const isOff = (d: string) => ["2026-12-04", "2026-12-11", "2026-12-16"].includes(d);

describe("demo exam dates", () => {
  it("school days skip the days off", () => {
    expect(schoolDays("2026-12-02", 4, isOff)).toEqual(["2026-12-02", "2026-12-03", "2026-12-05", "2026-12-06"]);
    expect(schoolDays("2026-12-01", 3, () => true)).toEqual([]);
  });

  it("one paper a day in the setup's order; the religion papers share a day", () => {
    const p = (id: number, classId: number, code: string, order: number, religion = false) => ({ id, classId, code, order, religion });
    const { dates, last } = planExamDates([
      p(1, 6, "101", 1), p(2, 6, "107", 2), p(3, 6, "111", 3, true), p(4, 6, "112", 4, true), p(5, 6, "109", 5),
      p(6, 7, "109", 2), p(7, 7, "101", 1),
    ], "2026-12-02", isOff);
    expect(Object.fromEntries(dates)).toEqual({
      1: "2026-12-02", 2: "2026-12-03", 3: "2026-12-05", 4: "2026-12-05", 5: "2026-12-06",
      7: "2026-12-02", 6: "2026-12-03",
    });
    expect(last).toBe("2026-12-06");
  });
});
