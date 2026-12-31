// npm test — the file manager's rules (T18.3): which kinds a person sees, the page's query.
import { describe, expect, it } from "vitest";
import { filesHref, isPublicKind, parseFileQuery, visibleKinds } from "./file-access";
import { FILE_KINDS } from "./file-kinds";

describe("visibleKinds", () => {
  it("the admin sees every kind when the plan has the modules", () => {
    expect(visibleKinds(["ADMIN"], new Set(["admission", "lessonplan", "fees"]))).toEqual([...FILE_KINDS]);
  });
  it("a module off hides its files (homework, admission)", () => {
    const v = visibleKinds(["ADMIN"], new Set());
    expect(v).not.toContain("homeworkFile");
    expect(v).not.toContain("applicantPhoto");
    expect(v).not.toContain("admissionDocument");
    expect(v).toContain("studentPhoto");
  });
  it("office staff: student photos and admission files only; a teacher nothing", () => {
    expect(visibleKinds(["OFFICE_STAFF"], new Set(["admission"]))).toEqual(["studentPhoto", "applicantPhoto", "admissionDocument", "entryPhoto"]);
    expect(visibleKinds(["TEACHER"], null)).toEqual([]);
  });
});

describe("parseFileQuery / filesHref", () => {
  it("unknown values fall back to the defaults", () => {
    expect(parseFileQuery({ kind: "secret", status: "x", sort: "y", page: "-2", q: "  রহিম  " })).toEqual({ kind: null, status: "all", size: "all", sort: "new", q: "রহিম", page: 1 });
  });
  it("round trip, defaults left out", () => {
    const q = parseFileQuery({ kind: "studentPhoto", status: "unused", sort: "big", page: "3", q: "a b" });
    expect(filesHref(q)).toBe("/admin/files?kind=studentPhoto&status=unused&sort=big&q=a+b&page=3");
    expect(filesHref(parseFileQuery({}))).toBe("/admin/files");
    expect(filesHref(q, { page: 1 })).not.toContain("page=");
    // T18.9 / T18.10: big pictures, old unused files
    expect(filesHref(parseFileQuery({ status: "oldUnused", size: "big" }))).toBe("/admin/files?status=oldUnused&size=big");
    expect(parseFileQuery({ size: "huge" }).size).toBe("all");
  });
  it("public kinds: the logo and the website's pictures, never a student's photo or a signature", () => {
    expect(["logo", "siteSlide", "siteHead", "galleryPhoto", "galleryThumb", "siteFacility", "sitePopup"].every(isPublicKind)).toBe(true);
    expect(["signature", "studentPhoto", "staffDocument", "applicantPhoto", "noticePdf"].some(isPublicKind)).toBe(false);
  });
});
