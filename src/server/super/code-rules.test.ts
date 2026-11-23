import { describe, expect, it } from "vitest";
import { countdown } from "@/lib/countdown";
import { CODE_MINUTES, minutesFor, parseCodeMinutes } from "./code-rules";

describe("code times (T14.7)", () => {
  it("a stored value outside the limits, or none, is the default", () => {
    expect(minutesFor("otp", 7)).toBe(7);
    expect(minutesFor("otp", undefined)).toBe(CODE_MINUTES.otp.default);
    expect(minutesFor("otp", 1)).toBe(5);
    expect(minutesFor("otp", 31)).toBe(5);
    expect(minutesFor("reset", 60)).toBe(60);
    expect(minutesFor("reset", 2.5)).toBe(10);
  });

  it("the form: whole minutes within the limits, Bangla digits too; says which one is wrong", () => {
    const form = (otp: string, reset: string) => parseCodeMinutes((k) => ({ otp, reset })[k]);
    expect(form("৩", " 15 ")).toEqual({ ok: true, value: { otp: 3, reset: 15 } });
    expect(form("2", "5")).toEqual({ ok: true, value: { otp: 2, reset: 5 } });
    expect(form("1", "10")).toEqual({ ok: false, error: "otp" });
    expect(form("5", "61")).toEqual({ ok: false, error: "reset" });
    expect(form("4.5", "10")).toEqual({ ok: false, error: "otp" });
    expect(form("", "10")).toEqual({ ok: false, error: "otp" });
    expect(parseCodeMinutes(() => null)).toEqual({ ok: false, error: "otp" });
  });
});

describe("the countdown on the page", () => {
  it("minutes and seconds; red in the last 30 seconds; over at 0", () => {
    expect(countdown(300)).toEqual({ m: 5, s: 0, done: false, urgent: false });
    expect(countdown(299.2)).toEqual({ m: 5, s: 0, done: false, urgent: false }); // rounds up: 0:00 only when over
    expect(countdown(65)).toEqual({ m: 1, s: 5, done: false, urgent: false });
    expect(countdown(30)).toEqual({ m: 0, s: 30, done: false, urgent: true });
    expect(countdown(0.4)).toEqual({ m: 0, s: 1, done: false, urgent: true });
    expect(countdown(0)).toEqual({ m: 0, s: 0, done: true, urgent: false });
    expect(countdown(-5)).toEqual({ m: 0, s: 0, done: true, urgent: false });
  });
});
