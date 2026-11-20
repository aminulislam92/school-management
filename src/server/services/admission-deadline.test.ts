import { describe, expect, it } from "vitest";
import { calledAdmitBy, deadlineState, lapsed, parseAdmitBy, reminderDue } from "./admission-deadline";

describe("the chosen's last day (T10.2)", () => {
  it("where a child stands", () => {
    expect(deadlineState(null, "2026-12-10")).toBe("none");
    expect(deadlineState("2026-12-15", "2026-12-10")).toBe("open");
    expect(deadlineState("2026-12-15", "2026-12-13")).toBe("soon");
    expect(deadlineState("2026-12-15", "2026-12-15")).toBe("lastDay");
    expect(deadlineState("2026-12-15", "2026-12-16")).toBe("over");
  });

  it("a reminder two days before and on the day, no other day", () => {
    expect(reminderDue("2026-12-15", "2026-12-13")).toBe("before");
    expect(reminderDue("2026-12-15", "2026-12-15")).toBe("lastDay");
    expect(reminderDue("2026-12-15", "2026-12-14")).toBeNull();
    expect(reminderDue("2026-12-15", "2026-12-16")).toBeNull();
    expect(reminderDue(null, "2026-12-15")).toBeNull();
  });

  it("past their day and not admitted", () => {
    const rows = [
      { id: 1, status: "SELECTED", admitBy: "2026-12-15", studentId: null },
      { id: 2, status: "SELECTED", admitBy: "2026-12-15", studentId: 9 },
      { id: 3, status: "ADMITTED", admitBy: "2026-12-15", studentId: 8 },
      { id: 4, status: "SELECTED", admitBy: "2026-12-20", studentId: null },
      { id: 5, status: "SELECTED", admitBy: null, studentId: null },
      { id: 6, status: "WAITING", admitBy: "2026-12-01", studentId: null },
      { id: 7, status: "SELECTED", admitBy: "2026-12-15", studentId: null, confirmedAt: new Date() }, // paid online (T10.3)
    ];
    expect(lapsed(rows, "2026-12-16").map((r) => r.id)).toEqual([1]);
  });

  it("a last day from the form; a called child's day", () => {
    expect(parseAdmitBy("", "2026-12-10")).toEqual({ ok: true, value: null });
    expect(parseAdmitBy("2026-12-12", "2026-12-10")).toEqual({ ok: true, value: "2026-12-12" });
    expect(parseAdmitBy("2026-12-09", "2026-12-10")).toEqual({ ok: false, error: "past" });
    expect(parseAdmitBy("12/12/2026", "2026-12-10")).toEqual({ ok: false, error: "date" });
    expect(calledAdmitBy(null, "2026-12-30")).toBe("2027-01-02");
    expect(calledAdmitBy("2027-01-05", "2026-12-30")).toBe("2027-01-05");
  });
});
