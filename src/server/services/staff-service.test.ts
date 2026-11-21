import { describe, expect, it } from "vitest";
import { addYears, ageOn, retirementOn, serviceLength, span, untilRetirement } from "./staff-service";

describe("retirement", () => {
  it("the day they turn 60, unless set by hand", () => {
    expect(retirementOn("1970-05-14")).toBe("2030-05-14");
    expect(retirementOn("1970-05-14", "2029-12-31")).toBe("2029-12-31");
    expect(retirementOn(null)).toBeNull();
    expect(retirementOn(null, "2031-01-01")).toBe("2031-01-01");
  });
  it("29 February retires on the 28th", () => {
    expect(addYears("1972-02-29", 60)).toBe("2032-02-29"); // 2032 is a leap year
    expect(addYears("1968-02-29", 60)).toBe("2028-02-29");
    expect(addYears("1964-02-29", 61)).toBe("2025-02-28");
  });
});

describe("service length", () => {
  it("years, months, days, borrowing the month before", () => {
    expect(span("2010-01-15", "2026-11-21")).toEqual({ years: 16, months: 10, days: 6 });
    expect(span("2010-01-31", "2010-03-01")).toEqual({ years: 0, months: 1, days: 1 }); // February has 28 days
    expect(span("2020-11-21", "2026-11-21")).toEqual({ years: 6, months: 0, days: 0 });
    expect(span("2026-11-22", "2026-11-21")).toBeNull();
  });
  it("from the first job, else this school; stops at retirement", () => {
    expect(serviceLength({ firstJoiningDate: "2005-03-01", joiningDate: "2012-01-01", retirement: null }, "2026-03-01")).toEqual({ years: 21, months: 0, days: 0 });
    expect(serviceLength({ firstJoiningDate: null, joiningDate: "2012-01-01", retirement: null }, "2026-03-01")).toEqual({ years: 14, months: 2, days: 0 });
    expect(serviceLength({ firstJoiningDate: "1990-01-01", joiningDate: null, retirement: "2020-01-01" }, "2026-03-01")).toEqual({ years: 30, months: 0, days: 0 });
    expect(serviceLength({ firstJoiningDate: null, joiningDate: null, retirement: null }, "2026-03-01")).toBeNull();
  });
  it("time left and age", () => {
    expect(untilRetirement("2030-05-14", "2026-11-21")).toEqual({ years: 3, months: 5, days: 23 });
    expect(untilRetirement("2020-01-01", "2026-11-21")).toBeNull();
    expect(ageOn("1970-05-14", "2026-11-21")).toBe(56);
    expect(ageOn("1970-11-22", "2026-11-21")).toBe(55);
  });
});
