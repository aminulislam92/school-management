// npm test — the finance reports' query (T21.6).
import { describe, expect, it } from "vitest";
import { dayBefore, parseReportQuery } from "./report-rules";

describe("parseReportQuery", () => {
  const T = "2026-12-09";
  it("defaults: receipts & payments from the fiscal year's start to today", () => {
    expect(parseReportQuery({}, T, "2026-07-01")).toEqual({ kind: "rp", from: "2026-07-01", to: T, account: null });
  });
  it("no future, from ≤ to, at most ~13 months, a known kind only", () => {
    expect(parseReportQuery({ kind: "book", from: "2026-12-20", to: "2027-01-01", account: "4" }, T, "2026-07-01")).toEqual({ kind: "book", from: T, to: T, account: 4 });
    expect(parseReportQuery({ kind: "x", from: "2020-01-01" }, T, "2026-07-01")).toMatchObject({ kind: "rp", from: "2025-11-04" });
  });
  it("the day before", () => {
    expect([dayBefore("2026-07-01"), dayBefore("2026-03-01")]).toEqual(["2026-06-30", "2026-02-28"]);
  });
});
