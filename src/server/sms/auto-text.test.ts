import { describe, expect, it } from "vitest";
import { fillTemplate } from "./parts";
import { absentKey, marksDecisionKey, marksRequestKey, resultKey, smsAmount, smsClass, smsDate, smsGpa, smsInt, smsLocale, smsNote, tidySms } from "./auto-text";

describe("automatic SMS text", () => {
  it("dates in the school's language", () => {
    expect(smsDate("2026-11-06", "bn")).toBe("৬ নভেম্বর");
    expect(smsDate("2026-11-06", "en")).toBe("6 November");
    expect([smsLocale("en"), smsLocale("bn"), smsLocale(null)]).toEqual(["en", "bn", "bn"]);
  });

  it("money from a Decimal string: grouped, no .00", () => {
    expect(smsAmount("1500.00", "bn")).toBe("১,৫০০");
    expect(smsAmount("1500.50", "bn")).toBe("১,৫০০.৫০");
    expect(smsAmount("125000", "en")).toBe("125,000");
    expect(smsAmount("99.5", "en")).toBe("99.50");
  });

  it("GPA, position, class", () => {
    expect(smsGpa("4.5", "A", "bn")).toBe("৪.৫০ (A)");
    expect(smsGpa("0.00", "F", "en")).toBe("0.00 (F)");
    expect(smsGpa("0.00", "", "bn")).toBe("—"); // comment-only class
    expect([smsInt(3, "bn"), smsInt(null, "bn")]).toEqual(["৩", "—"]);
    expect(smsClass("ষষ্ঠ শ্রেণি", "ক")).toBe("ষষ্ঠ শ্রেণি-ক");
  });

  it("a real absence SMS from the default template", () => {
    const t = "প্রিয় অভিভাবক, আজ {date} তারিখে {student_name} ({class}) অনুপস্থিত। - {school_name}";
    const r = fillTemplate(t, { date: smsDate("2026-11-06", "bn"), student_name: "রহিম উদ্দিন", class: smsClass("ষষ্ঠ শ্রেণি", "ক"), school_name: "ডেমো উচ্চ বিদ্যালয়" });
    expect(r).toEqual({ text: "প্রিয় অভিভাবক, আজ ৬ নভেম্বর তারিখে রহিম উদ্দিন (ষষ্ঠ শ্রেণি-ক) অনুপস্থিত। - ডেমো উচ্চ বিদ্যালয়", missing: [] });
  });

  it("keys", () => {
    expect(absentKey(12, "2026-11-06")).toBe("absent:12:2026-11-06");
    expect(resultKey(3, 12, "4.5", null)).toBe("result:3:12:4.50:-");
    expect(resultKey(3, 12, "4.50", 2)).toBe("result:3:12:4.50:2");
  });
});

describe("a time inside an SMS", () => {
  it("Dhaka time, with the part of the day in Bangla", async () => {
    const { smsDateTime } = await import("./auto-text");
    expect(smsDateTime(new Date("2026-12-05T04:00:00Z"), "bn")).toBe("৫ ডিসেম্বর, সকাল ১০:০০");
    expect(smsDateTime(new Date("2026-12-05T08:30:00Z"), "bn")).toBe("৫ ডিসেম্বর, দুপুর ২:৩০");
    expect(smsDateTime(new Date("2026-12-04T18:05:00Z"), "en")).toBe("5 December, 12:05 am");
    expect(smsDateTime(new Date("2026-12-05T10:00:00Z"), "en")).toBe("5 December, 4:00 pm");
  });
});

describe("marks request SMS (T4.19)", () => {
  it("keys: one per request and phone, one answer per request", () => {
    expect(marksRequestKey(5, "01711000000")).toBe("marks-request:5:01711000000");
    expect(marksDecisionKey(5)).toBe("marks-decision:5");
  });
  it("the admin's note, and no gap when there is none", () => {
    expect(smsNote(" খাতা জমার সময় শেষ। ", "bn")).toBe("কারণ: খাতা জমার সময় শেষ।");
    expect(smsNote("too late.", "en")).toBe("Reason: too late.");
    expect(smsNote("", "bn")).toBe("");
    expect(tidySms("অনুরোধ নামঞ্জুর হয়েছে।  - ডেমো স্কুল")).toBe("অনুরোধ নামঞ্জুর হয়েছে। - ডেমো স্কুল");
    expect(tidySms("was declined.  - Demo School")).toBe("was declined. - Demo School");
  });
});

describe("smsTime (T23.6)", () => {
  it("the Dhaka time alone, Bangla digits and the part of the day", async () => {
    const { smsTime } = await import("./auto-text");
    expect(smsTime(new Date("2026-11-12T08:05:00+06:00"), "bn")).toBe("সকাল ৮:০৫");
    expect(smsTime(new Date("2026-11-12T14:00:00+06:00"), "bn")).toBe("দুপুর ২:০০");
    expect(smsTime(new Date("2026-11-12T16:30:00+06:00"), "en")).toBe("4:30 pm");
  });
});
