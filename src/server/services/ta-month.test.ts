import { describe, expect, it } from "vitest";
import { hoursText, monthMinutes } from "./ta-month";

describe("a staff member's month (T23.7)", () => {
  it("adds up late, early and worked minutes; counts half days and days with an exit", () => {
    expect(monthMinutes([
      { lateMinutes: 0, earlyMinutes: 0, workedMinutes: 300, halfDay: false },
      { lateMinutes: 25, earlyMinutes: 10, workedMinutes: 270, halfDay: false },
      { lateMinutes: 95, earlyMinutes: 0, workedMinutes: null, halfDay: true },
    ])).toEqual({ lateMinutes: 120, earlyMinutes: 10, workedMinutes: 570, halfDays: 1, workedDays: 2 });
    expect(monthMinutes([])).toEqual({ lateMinutes: 0, earlyMinutes: 0, workedMinutes: 0, halfDays: 0, workedDays: 0 });
  });

  it("hours as h:mm", () => {
    expect([hoursText(570), hoursText(5), hoursText(0)]).toEqual(["9:30", "0:05", "0:00"]);
  });
});
