import { describe, expect, it } from "vitest";
import { interpretSearch, isEmptyScope, listHref, pageCount, parseStudentListParams, scopeWhere, searchWhere, teacherScope } from "./list-query";

describe("parseStudentListParams", () => {
  it("reads filters, with Bangla digits too", () => {
    expect(parseStudentListParams({ sessionId: "2", classId: "৯", sectionId: "14", status: "LEFT", q: "  রহিম   উদ্দিন ", page: "৩" })).toEqual({
      sessionId: 2, classId: 9, sectionId: 14, status: "LEFT", q: "রহিম উদ্দিন", page: 3,
    });
  });

  it("ignores anything odd instead of failing", () => {
    expect(parseStudentListParams({ sessionId: "abc", classId: "-1", sectionId: "0", status: "DELETED", page: "99999999", q: ["a", "b"] })).toEqual({
      sessionId: undefined, classId: undefined, sectionId: undefined, status: "ACTIVE", q: "a", page: 1,
    });
    expect(parseStudentListParams({}).status).toBe("ACTIVE");
    expect(parseStudentListParams({ q: "x".repeat(200) }).q).toHaveLength(60);
  });

  it("reads the group and gender; an unknown gender means everyone", () => {
    const q = parseStudentListParams({ groupId: "২", gender: "FEMALE" });
    expect([q.groupId, q.gender]).toEqual([2, "FEMALE"]);
    const odd = parseStudentListParams({ groupId: "x", gender: "female" });
    expect([odd.groupId, odd.gender]).toEqual([undefined, undefined]);
  });
});

describe("listHref", () => {
  const base = parseStudentListParams({ classId: "9", q: "রহিম", page: "3" });
  it("keeps the filters and leaves out defaults", () => {
    expect(listHref(base, { page: 4 })).toBe("/admin/students?classId=9&q=%E0%A6%B0%E0%A6%B9%E0%A6%BF%E0%A6%AE&page=4");
    expect(listHref(parseStudentListParams({}))).toBe("/admin/students");
    expect(listHref(base, { page: 1, q: "", classId: undefined, status: "ALL" })).toBe("/admin/students?status=ALL");
    expect(listHref(parseStudentListParams({ classId: "9", groupId: "1", gender: "MALE" }))).toBe("/admin/students?classId=9&groupId=1&gender=MALE");
  });
});

describe("interpretSearch", () => {
  it.each([
    ["", { kind: "none" }],
    ["2026-0007", { kind: "code", value: "2026-0007" }],
    ["২০২৬-৭", { kind: "code", value: "2026-0007" }],
    ["20260903", { kind: "code", value: "2026-0903" }], // the ID card's barcode (no dash)
    ["2026123456", { kind: "code", value: "2026-123456" }],
    ["12345678", { kind: "number", value: "12345678" }],
    ["01711-111111", { kind: "phone", value: "01711111111" }],
    ["+880 1711 111111", { kind: "phone", value: "01711111111" }],
    ["১২", { kind: "number", value: "12" }],
    ["20142611523456789", { kind: "number", value: "20142611523456789" }],
    ["rahim", { kind: "name", value: "rahim" }],
    ["রহিম", { kind: "name", value: "রহিম" }],
  ])("%s", (q, expected) => {
    expect(interpretSearch(q)).toEqual(expected);
  });
});

describe("searchWhere", () => {
  it("a short number also means a roll; a long one doesn't", () => {
    expect(searchWhere({ kind: "number", value: "12" })).toEqual({
      OR: [{ roll: 12 }, { student: { studentCode: { contains: "12" } } }, { student: { birthRegNo: { startsWith: "12" } } }],
    });
    expect(JSON.stringify(searchWhere({ kind: "number", value: "201426" }))).not.toContain("roll");
  });

  it("phone looks at the guardians; name at both names", () => {
    expect(searchWhere({ kind: "phone", value: "01711111111" })).toEqual({ student: { guardians: { some: { guardian: { phone: "01711111111" } } } } });
    expect(searchWhere({ kind: "name", value: "রহিম" })).toEqual({ student: { OR: [{ nameBn: { contains: "রহিম" } }, { nameEn: { contains: "রহিম" } }] } });
    expect(searchWhere({ kind: "none" })).toBeUndefined();
  });
});

describe("who sees which students", () => {
  const assigned = { subjectClassIds: [9, 9, 12], classTeacherSectionIds: [31] };

  it("office roles see everyone", () => {
    for (const roles of [["ADMIN"], ["OFFICE_STAFF"], ["ACCOUNTANT"], ["TEACHER", "ADMIN"]] as const) {
      expect(teacherScope(roles, assigned)).toEqual({ all: true });
    }
    expect(scopeWhere({ all: true })).toBeUndefined();
  });

  it("a teacher sees the classes they teach; a class teacher their sections; both roles get both", () => {
    expect(teacherScope(["TEACHER"], assigned)).toEqual({ all: false, classIds: [9, 12], sectionIds: [] });
    expect(teacherScope(["CLASS_TEACHER"], assigned)).toEqual({ all: false, classIds: [], sectionIds: [31] });
    const both = teacherScope(["TEACHER", "CLASS_TEACHER"], assigned);
    expect(scopeWhere(both)).toEqual({ OR: [{ classId: { in: [9, 12] } }, { sectionId: { in: [31] } }] });
  });

  it("nothing assigned → nothing to see", () => {
    const none = teacherScope(["TEACHER"], { subjectClassIds: [], classTeacherSectionIds: [] });
    expect(isEmptyScope(none)).toBe(true);
    expect(scopeWhere(none)).toEqual({ id: { in: [] } });
  });
});

describe("pageCount", () => {
  it("at least one page", () => {
    expect([pageCount(0), pageCount(25), pageCount(26), pageCount(51)]).toEqual([1, 1, 2, 3]);
  });
});
