import { describe, expect, it } from "vitest";
import { lateSummaryMonth, missingDue, offlineDue } from "./ta-notices";

const at = (s: string) => new Date(`${s}+06:00`);

describe("when time attendance tells the admins (T23.8)", () => {
  it("staff not in: from start + grace + 30 minutes", () => {
    expect(missingDue(at("2026-12-01T08:39:00"), 8 * 60, 10)).toBe(false);
    expect(missingDue(at("2026-12-01T08:40:00"), 8 * 60, 10)).toBe(true);
  });

  it("a machine offline: seen today, silent 30 minutes, in the school's day", () => {
    expect(offlineDue(at("2026-12-01T09:00:00"), at("2026-12-01T09:29:00"))).toBe(false);
    expect(offlineDue(at("2026-12-01T09:00:00"), at("2026-12-01T09:30:00"))).toBe(true);
    expect(offlineDue(at("2026-12-01T17:00:00"), at("2026-12-01T18:05:00"))).toBe(false); // evening
    expect(offlineDue(at("2026-11-30T16:00:00"), at("2026-12-01T09:00:00"))).toBe(false); // not seen today
    expect(offlineDue(null, at("2026-12-01T09:00:00"))).toBe(false);
  });

  it("last month's late summary on the 1st–3rd", () => {
    expect([lateSummaryMonth("2026-12-01"), lateSummaryMonth("2026-12-03"), lateSummaryMonth("2026-12-04"), lateSummaryMonth("2027-01-02")]).toEqual(["2026-11", "2026-11", null, "2026-12"]);
  });
});
