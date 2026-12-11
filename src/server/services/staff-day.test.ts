import { describe, expect, it } from "vitest";
import { lateAbsentDays, staffDay, type DayRules } from "./staff-day";

const day = new Date("2026-12-01T00:00:00+06:00");
const at = (hhmm: string, method: string | null = "FINGER") => ({ at: new Date(`2026-12-01T${hhmm}:00+06:00`), method });
const rules: DayRules = { start: 8 * 60, end: 13 * 60, grace: 10, halfDayAfter: 0, earlyLeave: 0, exitAfter: 30, methods: ["FINGER", "FACE"] };

describe("a staff member's day from punches (T23.5)", () => {
  it("first = in; last at least 30 minutes later = out; worked", () => {
    const d = staffDay([at("13:05"), at("07:55"), at("07:56"), at("12:00")], day, rules);
    expect(d).toMatchObject({ status: "PRESENT", lateMinutes: 0, earlyMinutes: 0, workedMinutes: 310, halfDay: false, rejected: 0 });
    expect(d.inAt?.toISOString()).toBe(at("07:55").at.toISOString());
    expect(d.outAt?.toISOString()).toBe(at("13:05").at.toISOString());
  });

  it("two presses at the door: entry only, no exit yet", () => {
    expect(staffDay([at("07:58"), at("08:00")], day, rules)).toMatchObject({ status: "PRESENT", outAt: null, workedMinutes: null, earlyMinutes: 0 });
  });

  it("late after the grace, counted from the start; half a day past the limit", () => {
    expect(staffDay([at("08:10")], day, rules)).toMatchObject({ status: "PRESENT", lateMinutes: 0 });
    expect(staffDay([at("08:11")], day, rules)).toMatchObject({ status: "LATE", lateMinutes: 11, halfDay: false });
    expect(staffDay([at("09:31")], day, { ...rules, halfDayAfter: 90 })).toMatchObject({ status: "LATE", lateMinutes: 91, halfDay: true });
  });

  it("left early: any time before the end, or only past the allowed minutes", () => {
    expect(staffDay([at("07:50"), at("12:40")], day, rules)).toMatchObject({ earlyMinutes: 20 });
    expect(staffDay([at("07:50"), at("12:40")], day, { ...rules, earlyLeave: 30 })).toMatchObject({ earlyMinutes: 0 });
    expect(staffDay([at("07:50"), at("12:20")], day, { ...rules, earlyLeave: 30 })).toMatchObject({ earlyMinutes: 40 });
  });

  it("a way not allowed (or unknown) doesn't count", () => {
    expect(staffDay([at("07:00", "CARD"), at("08:30", "FACE"), at("09:00", null)], day, rules)).toMatchObject({ status: "LATE", lateMinutes: 30, rejected: 2 });
    expect(staffDay([at("07:00", "CARD")], day, rules)).toMatchObject({ status: null, rejected: 1 });
  });

  it("N late days = 1 absent", () => {
    expect([lateAbsentDays(7, 3), lateAbsentDays(2, 3), lateAbsentDays(9, 0)]).toEqual([2, 0, 0]);
  });
});
