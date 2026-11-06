import { describe, expect, it } from "vitest";
import { absentStreak, streakSms, type Mark } from "./absence-streak";

const m = (...s: string[]): Mark[] => s.map((x, i) => ({ date: `2026-11-${String(20 - i).padStart(2, "0")}`, status: x as Mark["status"] }));

describe("absent in a row", () => {
  it("counts back from the newest mark until the student came", () => {
    expect(absentStreak(m("ABSENT", "ABSENT", "ABSENT", "PRESENT", "ABSENT"))).toEqual({ days: 3, since: "2026-11-18" });
    expect(absentStreak(m("PRESENT", "ABSENT"))).toEqual({ days: 0, since: null });
    expect(absentStreak([])).toEqual({ days: 0, since: null });
  });
  it("late and leave break it", () => {
    expect(absentStreak(m("ABSENT", "LATE", "ABSENT")).days).toBe(1);
    expect(absentStreak(m("ABSENT", "ABSENT", "LEAVE", "ABSENT")).days).toBe(2);
  });
  it("the daily SMS: normal, one notice on the day the limit is reached, then none", () => {
    expect([1, 6, 7, 8, 20].map((d) => streakSms(d, 7))).toEqual(["daily", "daily", "notice", "none", "none"]);
    expect(streakSms(3, 3)).toBe("notice");
  });
});
