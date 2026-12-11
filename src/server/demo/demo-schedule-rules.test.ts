// npm test — the demo reset's schedule (T22.6): the next time in Dhaka time, every 6/12 hours from
// the time, weekly on its day, never the backup hour; the 10-minute warning; the form.
import { describe, expect, it } from "vitest";
import { DEMO_STEPS } from "./demo-steps";
import { hitsBackup, minutesLeft, nextRun, parseScheduleForm, startMinutes } from "./demo-schedule-rules";

// 2026-12-11 is a Friday; 15:00 Dhaka = 09:00 UTC
const at = (iso: string) => new Date(iso);
const daily = { mode: "DAILY" as const, time: "03:30", everyHours: 12, weekday: 5 };

describe("the demo reset's schedule (T22.6)", () => {
  it("daily: tomorrow 03:30 Dhaka (21:30 UTC today); just before it: that one", () => {
    expect(nextRun(daily, at("2026-12-11T09:00:00Z")).toISOString()).toBe("2026-12-11T21:30:00.000Z");
    expect(nextRun(daily, at("2026-12-11T21:29:00Z")).toISOString()).toBe("2026-12-11T21:30:00.000Z");
    expect(nextRun(daily, at("2026-12-11T21:30:00Z")).toISOString()).toBe("2026-12-12T21:30:00.000Z"); // strictly after
  });

  it("every 12 hours from 03:30: 03:30 and 15:30; every 6: four times", () => {
    const s = { ...daily, mode: "EVERY_HOURS" as const };
    expect(startMinutes(s)).toEqual([210, 930]);
    expect(nextRun(s, at("2026-12-11T09:00:00Z")).toISOString()).toBe("2026-12-11T09:30:00.000Z"); // 15:30 Dhaka
    expect(startMinutes({ ...s, everyHours: 6, time: "04:00" })).toEqual([240, 600, 960, 1320]);
    expect(startMinutes({ ...s, everyHours: 6, time: "21:00" })).toEqual([180, 540, 900, 1260]); // past midnight: 03:00 first
  });

  it("weekly: the next Friday 03:30 Dhaka", () => {
    const s = { ...daily, mode: "WEEKLY" as const, weekday: 5 };
    // Friday 2026-12-11, 15:00 Dhaka: this Friday's 03:30 is gone → next Friday 2026-12-18 03:30 Dhaka = 12-17 21:30 UTC
    expect(nextRun(s, at("2026-12-11T09:00:00Z")).toISOString()).toBe("2026-12-17T21:30:00.000Z");
    expect(nextRun({ ...s, weekday: 6 }, at("2026-12-11T09:00:00Z")).toISOString()).toBe("2026-12-11T21:30:00.000Z"); // Saturday 03:30
  });

  it("never in the backup hour (02:00–02:59)", () => {
    expect(hitsBackup({ ...daily, time: "02:30" })).toBe(true);
    expect(hitsBackup({ ...daily, time: "03:00" })).toBe(false);
    expect(hitsBackup({ ...daily, mode: "EVERY_HOURS", everyHours: 12, time: "14:15" })).toBe(true); // 14:15 and 02:15
  });

  it("the warning: only in the last 10 minutes", () => {
    const next = at("2026-12-11T21:30:00Z");
    expect(minutesLeft(next, at("2026-12-11T21:19:00Z"))).toBeNull();
    expect(minutesLeft(next, at("2026-12-11T21:20:00Z"))).toBe(10);
    expect(minutesLeft(next, at("2026-12-11T21:29:30Z"))).toBe(1);
    expect(minutesLeft(next, at("2026-12-11T21:31:00Z"))).toBeNull();
    expect(minutesLeft(null, next)).toBeNull();
  });

  it("the form: all steps = null (all); none = refused; the backup hour refused", () => {
    const v = { isOn: "on", mode: "DAILY", time: "03:30", everyHours: "12", weekday: "5", steps: [...DEMO_STEPS] };
    expect(parseScheduleForm(v)).toEqual({ ok: true, data: { isOn: true, mode: "DAILY", time: "03:30", everyHours: 12, weekday: 5, steps: null } });
    expect(parseScheduleForm({ ...v, steps: ["students", "x"] })).toMatchObject({ ok: true, data: { steps: ["students"] } });
    expect(parseScheduleForm({ ...v, isOn: "", steps: [] })).toEqual({ ok: false, errors: { steps: "steps" } });
    expect(parseScheduleForm({ ...v, time: "02:10" })).toEqual({ ok: false, errors: { time: "backup" } });
    expect(parseScheduleForm({ ...v, time: "25:00", mode: "EVERY_HOURS", everyHours: "5" })).toEqual({ ok: false, errors: { time: "time", everyHours: "everyHours" } });
  });
});
