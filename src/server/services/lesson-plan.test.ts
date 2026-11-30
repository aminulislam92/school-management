import { describe, expect, it } from "vitest";
import { canEdit, canMarkTaught, handedInRate, teacherReport, dayCodeOf, forFamilies, nextClassDate, parseLessonPlanForm, parseTaught, planDate, review, statusOnSubmit, weekDays, weekStartOf, weekToTell, withCarried } from "./lesson-plan";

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

describe("after the class (T15.5)", () => {
  it("only a handed-in plan, once its day or week has begun", () => {
    expect(canMarkTaught("PUBLISHED", "2026-12-01", "2026-12-01")).toBe(true);
    expect(canMarkTaught("SUBMITTED", "2026-11-28", "2026-12-01")).toBe(true);
    expect(canMarkTaught("PUBLISHED", "2026-12-02", "2026-12-01")).toBe(false); // not yet
    expect(canMarkTaught("DRAFT", "2026-11-28", "2026-12-01")).toBe(false);
    expect(canMarkTaught("RETURNED", "2026-11-28", "2026-12-01")).toBe(false);
  });

  it("the form: done as it is; partly or not done needs a note; carrying over only then", () => {
    const f = (o: Record<string, string>) => parseTaught((k) => o[k] ?? null);
    expect(f({ taught: "DONE", carry: "on" })).toEqual({ ok: true, value: { taught: "DONE", note: null, carry: false } });
    expect(f({ taught: "PARTIAL", note: " " })).toEqual({ ok: false, error: "note" });
    expect(f({ taught: "NOT_DONE", note: "ঝড়ে স্কুল বন্ধ", carry: "on" })).toEqual({ ok: true, value: { taught: "NOT_DONE", note: "ঝড়ে স্কুল বন্ধ", carry: true } });
    expect(f({ taught: "MAYBE" })).toEqual({ ok: false, error: "taught" });
    expect(f({ taught: "PARTIAL", note: "x".repeat(301) })).toEqual({ ok: false, error: "note" });
  });

  it("the next class: next week; or the next school day with this subject in the routine", () => {
    const fri = new Set(["FRI"]);
    expect(dayCodeOf("2026-12-01")).toBe("TUE");
    expect(nextClassDate("WEEKLY", "2026-11-28", fri, null)).toBe("2026-12-05");
    expect(nextClassDate("DAILY", "2026-12-03", fri, null)).toBe("2026-12-05"); // Thursday → Saturday (Friday off)
    expect(nextClassDate("DAILY", "2026-12-01", fri, new Set(["SUN", "TUE"]))).toBe("2026-12-06"); // Tuesday → Sunday
    expect(nextClassDate("DAILY", "2026-12-01", fri, new Set())).toBeNull(); // the routine never has it
  });

  it("the rest goes on top of the next plan's method, once", () => {
    expect(withCarried(null, "বাকি: ভগ্নাংশ")).toBe("বাকি: ভগ্নাংশ");
    expect(withCarried("দলগত কাজ", "বাকি: ভগ্নাংশ")).toBe("বাকি: ভগ্নাংশ\n\nদলগত কাজ");
    expect(withCarried("বাকি: ভগ্নাংশ\n\nদলগত কাজ", "বাকি: ভগ্নাংশ")).toBe("বাকি: ভগ্নাংশ\n\nদলগত কাজ");
  });
});

describe("the head teacher's report (T15.6)", () => {
  it("per teacher: due, written, handed in, published, and how the classes went", () => {
    const r = teacherReport([
      { staffId: 1, due: 1, plans: [{ status: "PUBLISHED", taught: "DONE" }] },
      { staffId: 1, due: 3, plans: [{ status: "SUBMITTED", taught: null }, { status: "PUBLISHED", taught: "PARTIAL" }, { status: "DRAFT", taught: null }] },
      { staffId: 2, due: 2, plans: [{ status: "RETURNED", taught: null }, { status: "PUBLISHED", taught: "NOT_DONE" }] },
      { staffId: 3, due: 1, plans: [] },
    ]);
    expect(r.get(1)).toEqual({ due: 4, written: 4, handedIn: 3, published: 2, done: 1, partial: 1, notDone: 0, unmarked: 1 });
    expect(r.get(2)).toEqual({ due: 2, written: 2, handedIn: 1, published: 1, done: 0, partial: 0, notDone: 1, unmarked: 0 });
    expect(r.get(3)).toEqual({ due: 1, written: 0, handedIn: 0, published: 0, done: 0, partial: 0, notDone: 0, unmarked: 0 });
    expect([handedInRate(r.get(1)!), handedInRate(r.get(2)!), handedInRate({ due: 0, handedIn: 0 }), handedInRate({ due: 1, handedIn: 2 })]).toEqual([75, 50, null, 100]);
  });
});
