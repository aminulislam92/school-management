import { describe, expect, it } from "vitest";
import { feeReportHref, parseFeeReportQuery } from "./report-query";

const T = "2026-11-03";

describe("fee report address", () => {
  it("defaults to today's collection", () => {
    expect(parseFeeReportQuery({}, T)).toEqual({ view: "collection", from: T, to: T, sessionId: undefined, classId: undefined, sectionId: undefined });
  });

  it("a range: swapped if backwards, never in the future, at most a year", () => {
    expect(parseFeeReportQuery({ from: "2026-11-01", to: "2026-10-01" }, T)).toMatchObject({ from: "2026-10-01", to: "2026-11-01" });
    expect(parseFeeReportQuery({ from: "2026-10-01", to: "2026-12-31" }, T)).toMatchObject({ from: "2026-10-01", to: T });
    expect(parseFeeReportQuery({ from: "2020-01-01", to: "2026-11-03" }, T)).toMatchObject({ from: "2025-11-03", to: T });
    expect(parseFeeReportQuery({ view: "late", from: "garbage", to: "2026-10-05" }, T)).toMatchObject({ view: "late", from: "2026-10-05", to: "2026-10-05" });
  });

  it("dues filters; bad numbers are ignored", () => {
    expect(parseFeeReportQuery({ view: "dues", classId: "9", sectionId: "-3", sessionId: "x" }, T)).toMatchObject({ view: "dues", classId: 9, sectionId: undefined, sessionId: undefined });
    expect(parseFeeReportQuery({ view: "nope" }, T).view).toBe("collection");
  });

  it("links keep only what the view uses", () => {
    const q = parseFeeReportQuery({ view: "dues", classId: "9", from: "2026-10-01" }, T);
    expect(feeReportHref(q)).toBe("/admin/fees/reports?view=dues&classId=9");
    expect(feeReportHref(q, { view: "collection" })).toBe("/admin/fees/reports?view=collection&from=2026-10-01&to=2026-11-03");
    expect(feeReportHref(q, {}, "/api/export/fee-dues")).toBe("/api/export/fee-dues?view=dues&classId=9");
  });
});
