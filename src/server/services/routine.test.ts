import { describe, expect, it } from "vitest";
import { findClashes, overlaps, readRoutineForm, timeErrors, weekFrom } from "./routine";

describe("routine times", () => {
  it("overlap means sharing a minute, not touching", () => {
    expect(overlaps({ start: "08:00", end: "08:45" }, { start: "08:30", end: "09:15" })).toBe(true);
    expect(overlaps({ start: "08:00", end: "08:45" }, { start: "08:45", end: "09:30" })).toBe(false);
  });
  it("each period ends after it starts and before the next begins", () => {
    expect(timeErrors([{ periodNo: 1, start: "08:00", end: "08:45" }, { periodNo: 2, start: "08:40", end: "09:20" }, { periodNo: 3, start: "10:00", end: "09:00" }, { periodNo: 4, start: "8:00", end: "" }])).toEqual({ 2: "overlap", 3: "order", 4: "time" });
    expect(timeErrors([{ periodNo: 1, start: "08:00", end: "08:45" }, { periodNo: 2, start: "08:45", end: "09:30" }])).toEqual({});
  });
});

describe("a teacher in two places at once", () => {
  const times = [{ periodNo: 1, start: "08:00", end: "08:45" }, { periodNo: 2, start: "08:45", end: "09:30" }];
  const booked = [{ day: "SUN" as const, start: "08:30", end: "09:10", staffId: 7, where: { bn: "ষষ্ঠ B", en: "Six B" } }];
  it("the same day and overlapping times in another section", () => {
    const cells = [
      { day: "SUN" as const, periodNo: 1, subjectId: 1, staffId: 7, room: null },
      { day: "SUN" as const, periodNo: 2, subjectId: 1, staffId: 7, room: null },
      { day: "MON" as const, periodNo: 1, subjectId: 1, staffId: 7, room: null },
      { day: "SUN" as const, periodNo: 1, subjectId: 1, staffId: 8, room: null },
    ];
    expect(findClashes(cells, times, booked)).toEqual([
      { day: "SUN", periodNo: 1, staffId: 7, where: { bn: "ষষ্ঠ B", en: "Six B" } },
      { day: "SUN", periodNo: 2, staffId: 7, where: { bn: "ষষ্ঠ B", en: "Six B" } },
    ]);
  });
});

describe("the routine form", () => {
  it("reads times and only the cells that have something", () => {
    const f = new FormData();
    f.set("t:1:start", "08:00"); f.set("t:1:end", "08:45"); f.set("t:2:start", "08:45"); f.set("t:2:end", "09:30");
    f.set("c:SUN:1:subject", "3"); f.set("c:SUN:1:staff", "7"); f.set("c:SUN:2:room", " ১০১ "); f.set("c:MON:1:subject", "x");
    expect(readRoutineForm(f, ["SUN", "MON"], 2)).toEqual({
      times: [{ periodNo: 1, start: "08:00", end: "08:45" }, { periodNo: 2, start: "08:45", end: "09:30" }],
      cells: [{ day: "SUN", periodNo: 1, subjectId: 3, staffId: 7, room: null }, { day: "SUN", periodNo: 2, subjectId: null, staffId: null, room: "১০১" }],
    });
  });
  it("the week from today", () => {
    expect(weekFrom(["SAT", "SUN", "MON", "TUE", "WED", "THU"], "TUE")).toEqual(["TUE", "WED", "THU", "SAT", "SUN", "MON"]);
    expect(weekFrom(["SAT", "SUN"], "FRI")).toEqual(["SAT", "SUN"]);
  });
});
