import { describe, expect, it } from "vitest";
import { fillTemplate } from "./parts";
import { absentKey, resultKey, smsAmount, smsClass, smsDate, smsGpa, smsInt, smsLocale } from "./auto-text";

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
