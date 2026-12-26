import { describe, expect, it } from "vitest";
import { holidayRanges } from "@/server/services/school-days";
import { clockLabel, holidayBanner, splitHolidays } from "./site-holidays-rules";

const days = (title: string, dates: string[], o: { closesAt?: string | null; onWebsite?: boolean } = {}) => dates.map((date) => ({ date, title, ...o }));
const ranges = holidayRanges([
  ...days("বিজয় দিবস", ["2026-12-16"]),
  ...days("শীতকালীন ছুটি", ["2026-12-22", "2026-12-23", "2026-12-24"]),
  ...days("শিক্ষক সভা", ["2026-12-20"], { closesAt: "12:00" }),
  ...days("ভেতরের ছুটি", ["2026-12-19"], { onWebsite: false }),
]);

describe("the home page's holiday bar (T27.3)", () => {
  it("today's holiday wins; a part day keeps its time", () => {
    expect(holidayBanner(ranges, "2026-12-20")).toMatchObject({ when: "today", range: { title: "শিক্ষক সভা", closesAt: "12:00" } });
    expect(holidayBanner(ranges, "2026-12-23")).toMatchObject({ when: "today", range: { title: "শীতকালীন ছুটি", from: "2026-12-22", to: "2026-12-24" } });
  });
  it("tomorrow, or the nearest within three days; a holiday hidden from the website never shows", () => {
    expect(holidayBanner(ranges, "2026-12-15")).toMatchObject({ when: "tomorrow", range: { title: "বিজয় দিবস" } });
    expect(holidayBanner(ranges, "2026-12-17")).toMatchObject({ when: "soon", range: { title: "শিক্ষক সভা" } }); // the 19th is hidden
    expect(holidayBanner(ranges, "2026-12-12")).toBeNull(); // four days before
    expect(holidayBanner(ranges, "2026-12-25")).toBeNull(); // all over
  });
});

describe("the holidays page (T27.4)", () => {
  it("still to come first (a range on now counts), then the past; hidden ones left out", () => {
    const { coming, past } = splitHolidays(ranges, "2026-12-23");
    expect(coming.map((r) => r.title)).toEqual(["শীতকালীন ছুটি"]);
    expect(past.map((r) => r.title)).toEqual(["বিজয় দিবস", "শিক্ষক সভা"]);
  });
  it("days with the same name stay apart when one closes early", () => {
    const r = holidayRanges([...days("পরীক্ষা", ["2027-01-10"]), ...days("পরীক্ষা", ["2027-01-11"], { closesAt: "11:00" })]);
    expect(r.map((x) => [x.from, x.closesAt])).toEqual([["2027-01-10", null], ["2027-01-11", "11:00"]]);
  });
});

describe("a part-day holiday's time, as people say it", () => {
  it("Bangla: the part of the day and a 12-hour clock; English: am/pm", () => {
    const bnDigits = (n: number) => n.toLocaleString("bn-BD");
    expect(clockLabel("12:00", true, bnDigits)).toBe("দুপুর ১২:০০");
    expect(clockLabel("11:30", true, bnDigits)).toBe("সকাল ১১:৩০");
    expect(clockLabel("15:05", true, bnDigits)).toBe("বিকাল ৩:০৫");
    expect(clockLabel("18:00", true)).toBe("সন্ধ্যা 6:00");
    expect(clockLabel("12:00", false)).toBe("12:00 pm");
    expect(clockLabel("09:15", false)).toBe("9:15 am");
  });
});
