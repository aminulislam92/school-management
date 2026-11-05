import { describe, expect, it } from "vitest";
import { creditsFor, driverOrder, retryDelayMinutes } from "./adapter";
import { fillTemplate, smsEncoding, smsParts } from "./parts";

const x = (n: number, ch = "a") => ch.repeat(n);

describe("SMS encoding", () => {
  it("plain English is GSM-7; one Bangla letter, ৳ or an emoji makes it Unicode", () => {
    expect(smsEncoding("Dear guardian, Rahim is absent today. - Demo School")).toBe("GSM7");
    expect(smsEncoding("Fee: Tk 500 {ok} [x] €")).toBe("GSM7");
    expect(smsEncoding("Tk 500 paid. ধন্যবাদ")).toBe("UCS2");
    expect(smsEncoding("৳500")).toBe("UCS2");
    expect(smsEncoding("Good 👍")).toBe("UCS2");
  });
});

describe("SMS parts", () => {
  it("GSM-7: 160 in one part, then parts of 153", () => {
    expect(smsParts("")).toMatchObject({ parts: 0 });
    expect(smsParts(x(160))).toMatchObject({ encoding: "GSM7", parts: 1, left: 0 });
    expect(smsParts(x(161))).toMatchObject({ parts: 2, perPart: 153, left: 145 });
    expect(smsParts(x(306))).toMatchObject({ parts: 2, left: 0 });
    expect(smsParts(x(307)).parts).toBe(3);
  });

  it("GSM-7 extension characters count 2 and are never split", () => {
    expect(smsParts(x(80, "{"))).toMatchObject({ units: 160, parts: 1 });
    expect(smsParts(x(81, "{")).parts).toBe(2);
    // 152 a's then "{": 154 units would not fit part 1 of 153 → "{" moves to part 2
    expect(smsParts(x(152) + "{" + x(10))).toMatchObject({ parts: 2, left: 153 - 12 });
  });

  it("Bangla: 70 in one part, then parts of 67", () => {
    const bn = "অ";
    expect(smsParts(x(70, bn))).toMatchObject({ encoding: "UCS2", parts: 1, left: 0 });
    expect(smsParts(x(71, bn))).toMatchObject({ parts: 2, perPart: 67, left: 63 });
    expect(smsParts(x(134, bn)).parts).toBe(2);
    expect(smsParts(x(135, bn)).parts).toBe(3);
  });

  it("a real Bangla absence SMS", () => {
    const sms = "প্রিয় অভিভাবক, আজ ১২ নভেম্বর তারিখে রহিম উদ্দিন (ষষ্ঠ শ্রেণি) অনুপস্থিত। - ডেমো উচ্চ বিদ্যালয়";
    const p = smsParts(sms);
    expect([p.encoding, p.units, p.parts]).toEqual(["UCS2", [...sms].length, 2]);
  });

  it("emoji take 2 and are never split across parts", () => {
    expect(smsParts(x(35, "😀"))).toMatchObject({ units: 70, parts: 1 });
    expect(smsParts(x(66, "অ") + "😀")).toMatchObject({ units: 68, parts: 1 });
    // 66 + 2 + 3 = 71 → two parts; the emoji at units 67–68 must go whole into part 2
    expect(smsParts(x(66, "অ") + "😀" + x(3, "অ"))).toMatchObject({ parts: 2, left: 67 - 5 });
  });
});

describe("templates", () => {
  it("fills the variables; lists the ones that are missing", () => {
    const body = "{student_name} ({class}) অনুপস্থিত। {date} - {school_name} {studnt}";
    expect(fillTemplate(body, { student_name: "রহিম", class: "ষষ্ঠ", date: "১২ নভেম্বর", school_name: "ডেমো" })).toEqual({
      text: "রহিম (ষষ্ঠ) অনুপস্থিত। ১২ নভেম্বর - ডেমো {studnt}",
      missing: ["studnt"],
    });
    expect(fillTemplate("Tk {amount}", { amount: 500 }).text).toBe("Tk 500");
  });
});

describe("drivers", () => {
  const s = { primary: "MOBILE_GATEWAY" as const, fallback: true, otp: "PROVIDER_API" as const };
  it("OTP by its own driver; urgent ones fall back to the provider; others wait for the phones", () => {
    expect(driverOrder(s, "OTP")).toEqual(["PROVIDER_API", "MOBILE_GATEWAY"]);
    expect(driverOrder(s, "ABSENT")).toEqual(["MOBILE_GATEWAY", "PROVIDER_API"]);
    expect(driverOrder(s, "RECEIPT")).toEqual(["MOBILE_GATEWAY", "PROVIDER_API"]);
    expect(driverOrder(s, "DUE_REMINDER")).toEqual(["MOBILE_GATEWAY"]);
    expect(driverOrder(s, "BULK")).toEqual(["MOBILE_GATEWAY"]);
    expect(driverOrder({ ...s, primary: "PROVIDER_API" }, "BULK")).toEqual(["PROVIDER_API", "MOBILE_GATEWAY"]);
    expect(driverOrder({ ...s, fallback: false }, "ABSENT")).toEqual(["MOBILE_GATEWAY"]);
  });
  it("credits: one per part, whichever way", () => {
    expect([creditsFor(3), creditsFor(1)]).toEqual([3, 1]);
  });
  it("retry waits grow", () => {
    expect([1, 2, 3, 9].map(retryDelayMinutes)).toEqual([1, 5, 15, 15]);
  });
});
