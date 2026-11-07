import { describe, expect, it } from "vitest";
import { looksLikePdf, mayRead, noticeWhere, parseNoticeForm } from "./notice-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("notice form", () => {
  it("reads it; class / section only for those audiences", () => {
    expect(parseNoticeForm(form({ title: "  শীতকালীন   ছুটি ", body: "২০-৩১ ডিসেম্বর\r\nছুটি", audience: "ALL", classId: "3" }))).toEqual({
      ok: true, data: { title: "শীতকালীন ছুটি", body: "২০-৩১ ডিসেম্বর\nছুটি", audience: "ALL", classId: null, sectionId: null, onWebsite: false },
    });
    expect(parseNoticeForm(form({ title: "সভা", body: "x", audience: "SECTION", sectionId: "৭" }))).toMatchObject({ ok: true, data: { sectionId: 7 } });
  });
  it("on the public home page: only a notice for everyone", () => {
    expect(parseNoticeForm(form({ title: "ভর্তি", body: "x", audience: "ALL", onWebsite: "on" }))).toMatchObject({ ok: true, data: { onWebsite: true } });
    expect(parseNoticeForm(form({ title: "সভা", body: "x", audience: "STAFF", onWebsite: "on" }))).toMatchObject({ ok: true, data: { onWebsite: false } });
  });
  it("refuses", () => {
    expect(parseNoticeForm(form({ title: "x", body: "", audience: "X" }))).toEqual({ ok: false, errors: { title: "required", body: "required", audience: "audience" } });
    expect(parseNoticeForm(form({ title: "সভা", body: "x", audience: "CLASS" }))).toEqual({ ok: false, errors: { classId: "classId" } });
    expect(parseNoticeForm(form({ title: "অ".repeat(151), body: "x", audience: "ALL" }))).toEqual({ ok: false, errors: { title: "long" } });
  });
});

describe("who reads which notice", () => {
  const staff = { kind: "staff" } as const;
  const family = { kind: "family" as const, classIds: [3], sectionIds: [10] };
  const n = (audience: "ALL" | "STAFF" | "STUDENTS_GUARDIANS" | "CLASS" | "SECTION", classId: number | null = null, sectionId: number | null = null, publishedAt: Date | null = new Date()) => ({ audience, classId, sectionId, publishedAt });
  it("staff: everyone's and staff notices", () => {
    expect([n("ALL"), n("STAFF"), n("STUDENTS_GUARDIANS"), n("CLASS", 3)].map((x) => mayRead(staff, x))).toEqual([true, true, false, false]);
  });
  it("families: everyone's, families', their own class and section", () => {
    expect([n("ALL"), n("STAFF"), n("STUDENTS_GUARDIANS"), n("CLASS", 3), n("CLASS", 4), n("SECTION", null, 10), n("SECTION", null, 11)].map((x) => mayRead(family, x))).toEqual([true, false, true, true, false, true, false]);
  });
  it("a draft: nobody", () => {
    expect(mayRead(staff, n("ALL", null, null, null))).toBe(false);
  });
  it("the database filter says the same", () => {
    expect(noticeWhere(staff)).toEqual({ publishedAt: { not: null }, audience: { in: ["ALL", "STAFF"] } });
    expect(noticeWhere({ kind: "family", classIds: [], sectionIds: [] })).toEqual({ publishedAt: { not: null }, OR: [{ audience: { in: ["ALL", "STUDENTS_GUARDIANS"] } }] });
  });
  it("a PDF is a PDF", () => {
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7 ..."))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("<html>"))).toBe(false);
  });
});
