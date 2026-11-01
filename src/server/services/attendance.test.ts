import { describe, expect, it } from "vitest";
import { addMonthsYm, daysOfMonth, isAttendanceStatus, isYm, tally } from "./attendance";

describe("attendance rules", () => {
  it("counts days; late counts as attended, leave is left out of the rate", () => {
    expect(tally(["PRESENT", "PRESENT", "LATE", "ABSENT", "LEAVE", null, undefined])).toEqual({
      present: 2, late: 1, absent: 1, leave: 1, marked: 5, rate: 75,
    });
    expect(tally(["PRESENT", "ABSENT", "ABSENT"]).rate).toBe(33);
    expect(tally(["LEAVE", "LEAVE"]).rate).toBeNull(); // only leave: no rate
    expect(tally([]).rate).toBeNull();
  });

  it("checks statuses and months", () => {
    expect(["PRESENT", "LEAVE", "present", "", null].map(isAttendanceStatus)).toEqual([true, true, false, false, false]);
    expect(["2026-11", "2026-13", "2026-1", "26-11", ""].map(isYm)).toEqual([true, false, false, false, false]);
  });

  it("lists a month's days and moves between months", () => {
    expect(daysOfMonth("2026-02")).toHaveLength(28);
    expect(daysOfMonth("2028-02").at(-1)).toBe("2028-02-29");
    expect(daysOfMonth("2026-11").slice(0, 2)).toEqual(["2026-11-01", "2026-11-02"]);
    expect([addMonthsYm("2026-01", -1), addMonthsYm("2026-12", 1), addMonthsYm("2026-11", 0)]).toEqual(["2025-12", "2027-01", "2026-11"]);
  });
});
