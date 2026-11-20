import { describe, expect, it } from "vitest";
import { insideSession, parseStudentLeaveForm } from "./student-leave-schema";

const TODAY = "2026-11-20";

describe("parseStudentLeaveForm", () => {
  const ok = { from: "2026-11-23", to: "2026-11-24", reason: " fever  " };
  it("cleans a good request; an empty 'to' is one day", () => {
    expect(parseStudentLeaveForm(ok, TODAY)).toEqual({ ok: true, data: { from: "2026-11-23", to: "2026-11-24", reason: "fever" } });
    expect(parseStudentLeaveForm({ ...ok, to: "" }, TODAY)).toEqual({ ok: true, data: { from: "2026-11-23", to: "2026-11-23", reason: "fever" } });
  });
  it("guardians go back 7 days; the office further", () => {
    expect(parseStudentLeaveForm({ ...ok, from: "2026-11-13", to: "2026-11-13" }, TODAY).ok).toBe(true);
    expect(parseStudentLeaveForm({ ...ok, from: "2026-11-12", to: "2026-11-12" }, TODAY)).toEqual({ ok: false, errors: { from: "tooOld" } });
    expect(parseStudentLeaveForm({ ...ok, from: "2026-10-01", to: "2026-10-02" }, TODAY, true).ok).toBe(true);
  });
  it("at most 30 days, at most 90 days ahead, a reason", () => {
    expect(parseStudentLeaveForm({ ...ok, to: "2026-12-22" }, TODAY).ok).toBe(true); // 30 days
    expect(parseStudentLeaveForm({ ...ok, to: "2026-12-23" }, TODAY)).toEqual({ ok: false, errors: { to: "tooLong" } });
    expect(parseStudentLeaveForm({ ...ok, from: "2027-02-19", to: "2027-02-19" }, TODAY)).toEqual({ ok: false, errors: { from: "tooFar" } });
    expect(parseStudentLeaveForm({ ...ok, reason: "x", to: "2026-11-22" }, TODAY)).toEqual({ ok: false, errors: { to: "beforeFrom", reason: "reason" } });
  });
});

describe("insideSession", () => {
  it("both ends inside", () => {
    const s = { from: "2026-01-01", to: "2026-12-31" };
    expect(insideSession({ from: "2026-12-30", to: "2026-12-31" }, s)).toBe(true);
    expect(insideSession({ from: "2026-12-30", to: "2027-01-02" }, s)).toBe(false);
  });
});
