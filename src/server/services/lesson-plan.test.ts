import { describe, expect, it } from "vitest";
import { canEdit, forFamilies, parseLessonPlanForm, planDate, review, statusOnSubmit, weekDays, weekStartOf, weekToTell } from "./lesson-plan";

describe("class plans (T15.1)", () => {
  it("the week starts on Saturday", () => {
    expect(weekStartOf("2026-11-21")).toBe("2026-11-21"); // a Saturday
    expect(weekStartOf("2026-11-27")).toBe("2026-11-21"); // the Friday after
    expect(weekStartOf("2026-11-28")).toBe("2026-11-28");
    expect(weekStartOf("2027-01-01")).toBe("2026-12-26"); // over the year's end
    expect(weekDays("2026-11-21")).toEqual(["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
    expect([planDate("DAILY", "2026-11-25"), planDate("WEEKLY", "2026-11-25")]).toEqual(["2026-11-25", "2026-11-21"]);
  });

  it("who may change it, what handing in does, the reviewer's answer", () => {
    expect(["DRAFT", "SUBMITTED", "RETURNED", "PUBLISHED"].map((s) => canEdit(s as never))).toEqual([true, false, true, false]);
    expect([statusOnSubmit(true), statusOnSubmit(false)]).toEqual(["SUBMITTED", "PUBLISHED"]);
    expect(review("SUBMITTED", "approve", "")).toEqual({ ok: true, status: "PUBLISHED" });
    expect(review("SUBMITTED", "return", "  ")).toEqual({ ok: false, error: "note" });
    expect(review("SUBMITTED", "return", "শিখনফল লিখুন")).toEqual({ ok: true, status: "RETURNED" });
    expect(review("DRAFT", "approve", "")).toEqual({ ok: false, error: "notWaiting" });
  });

  it("families see the topic and outcomes unless the school shows everything", () => {
    const p = { topic: "ভগ্নাংশ", outcomes: "যোগ করতে পারবে", method: "দলগত কাজ", materials: "চক", assessment: "প্রশ্ন" };
    expect(forFamilies(p, false)).toEqual({ topic: "ভগ্নাংশ", outcomes: "যোগ করতে পারবে", method: null, materials: null, assessment: null });
    expect(forFamilies(p, true)).toEqual(p);
  });

  it("the form: a topic, a real date (a weekly one kept as its Saturday), sizes", () => {
    const form = (o: Record<string, string>) => parseLessonPlanForm((k) => ({ kind: "WEEKLY", date: "2026-11-25", sectionId: "3", subjectId: "7", topic: " ভগ্নাংশ ", outcomes: "", method: "", materials: "", assessment: "", ...o })[k] ?? null);
    expect(form({})).toEqual({ ok: true, value: { kind: "WEEKLY", date: "2026-11-21", sectionId: 3, subjectId: 7, topic: "ভগ্নাংশ", outcomes: null, method: null, materials: null, assessment: null } });
    expect(form({ kind: "MONTHLY" })).toEqual({ ok: false, error: "kind" });
    expect(form({ date: "2026-13-40" })).toEqual({ ok: false, error: "date" });
    expect(form({ date: "2026-02-30" })).toEqual({ ok: false, error: "date" });
    expect(form({ topic: "  " })).toEqual({ ok: false, error: "topic" });
    expect(form({ method: "x".repeat(4001) })).toEqual({ ok: false, error: "method" });
    expect(form({ sectionId: "abc" })).toEqual({ ok: false, error: "sectionId" });
  });
});

describe("telling families (T15.4)", () => {
  it("Friday evening: the coming week; any other day: the week running", () => {
    expect(weekToTell("2026-12-04")).toBe("2026-12-05"); // Friday → the Saturday after
    expect(weekToTell("2026-12-05")).toBe("2026-12-05"); // Saturday
    expect(weekToTell("2026-12-01")).toBe("2026-11-28"); // Tuesday
    expect(weekToTell("2026-12-31")).toBe("2026-12-26"); // Thursday, over the year's end next day
  });
});
