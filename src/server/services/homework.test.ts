import { describe, expect, it } from "vitest";
import { daysLeft, parseHomeworkForm, portalFrom } from "./homework";

const form = (o: Record<string, string> = {}) => (k: string) => ({ sectionId: "3", subjectId: "7", title: " অনুশীলনী ৩.২ ", details: "১ থেকে ৫ নম্বর\r\nখাতায়", dueDate: "2026-12-03", ...o })[k] ?? null;

describe("homework (T15.7)", () => {
  it("the form: trimmed, details kept as lines, a due date from today to 120 days ahead", () => {
    expect(parseHomeworkForm(form(), "2026-12-01")).toEqual({ ok: true, value: { sectionId: 3, subjectId: 7, title: "অনুশীলনী ৩.২", details: "১ থেকে ৫ নম্বর\nখাতায়", dueDate: "2026-12-03" } });
    expect(parseHomeworkForm(form({ details: "  " }), "2026-12-01")).toMatchObject({ ok: true, value: { details: null } });
    expect(parseHomeworkForm(form({ dueDate: "2026-12-01" }), "2026-12-01").ok).toBe(true); // today
    expect(parseHomeworkForm(form({ dueDate: "2026-11-30" }), "2026-12-01")).toEqual({ ok: false, error: "dueDate" });
    expect(parseHomeworkForm(form({ dueDate: "2027-03-31" }), "2026-12-01")).toEqual({ ok: true, value: expect.objectContaining({ dueDate: "2027-03-31" }) }); // 120 days
    expect(parseHomeworkForm(form({ dueDate: "2027-04-01" }), "2026-12-01")).toEqual({ ok: false, error: "dueDate" });
    expect(parseHomeworkForm(form({ dueDate: "2026-02-30" }), "2026-01-01")).toEqual({ ok: false, error: "dueDate" });
  });

  it("changing an old one: its past due date may stay, a new past one may not", () => {
    expect(parseHomeworkForm(form({ dueDate: "2026-11-20" }), "2026-12-01", "2026-11-20").ok).toBe(true);
    expect(parseHomeworkForm(form({ dueDate: "2026-11-21" }), "2026-12-01", "2026-11-20")).toEqual({ ok: false, error: "dueDate" });
  });

  it("refuses what is missing or too long", () => {
    expect(parseHomeworkForm(form({ sectionId: "x" }), "2026-12-01")).toEqual({ ok: false, error: "sectionId" });
    expect(parseHomeworkForm(form({ subjectId: "0" }), "2026-12-01")).toEqual({ ok: false, error: "subjectId" });
    expect(parseHomeworkForm(form({ title: " " }), "2026-12-01")).toEqual({ ok: false, error: "title" });
    expect(parseHomeworkForm(form({ title: "ক".repeat(201) }), "2026-12-01")).toEqual({ ok: false, error: "title" });
    expect(parseHomeworkForm(form({ details: "ক".repeat(4001) }), "2026-12-01")).toEqual({ ok: false, error: "details" });
  });

  it("days left and how far back families see", () => {
    expect([daysLeft("2026-12-03", "2026-12-01"), daysLeft("2026-12-01", "2026-12-01"), daysLeft("2026-11-29", "2026-12-01")]).toEqual([2, 0, -2]);
    expect(portalFrom("2026-12-01")).toBe("2026-11-17");
  });
});
