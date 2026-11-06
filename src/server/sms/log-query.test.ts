import { describe, expect, it } from "vitest";
import { logHref, parseLogParams } from "./log-query";

describe("SMS log filters", () => {
  it("reads what it knows, ignores the rest", () => {
    expect(parseLogParams({ purpose: "ABSENT", status: "FAILED", q: "+880 1711-000001", month: "২০২৬-১১", page: "২" })).toEqual({ purpose: "ABSENT", status: "FAILED", phone: "01711000001", month: "2026-11", page: 2 });
    expect(parseLogParams({ purpose: "X", status: ["SENT", "x"], q: "abc", month: "2026-13", page: "-1" })).toEqual({ purpose: null, status: "SENT", phone: null, month: null, page: 1 });
  });
  it("part of a number is fine", () => {
    expect(parseLogParams({ q: "০০০১" }).phone).toBe("0001");
  });
  it("links keep the filters and go back to page 1", () => {
    const q = parseLogParams({ purpose: "BULK", page: "3" });
    expect(logHref(q)).toBe("/admin/sms/logs?purpose=BULK");
    expect(logHref(q, { page: 4 })).toBe("/admin/sms/logs?purpose=BULK&page=4");
    expect(logHref(q, { purpose: null })).toBe("/admin/sms/logs");
  });
});
