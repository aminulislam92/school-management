import { describe, expect, it } from "vitest";
import { auditHref, auditWhere, changeRows, changeText, parseAuditParams, showValue } from "./audit-query";

describe("parseAuditParams", () => {
  it("reads good filters, Bangla digits too", () => {
    expect(parseAuditParams({ entity: "Payment", action: "VOID", user: "১২", from: "২০২৬-১১-০১", to: "2026-11-30", q: " 345 ", page: "2" })).toEqual({
      entity: "Payment", action: "VOID", user: 12, from: "2026-11-01", to: "2026-11-30", q: "345", page: 2,
    });
  });
  it("ignores odd values instead of failing", () => {
    expect(parseAuditParams({ entity: "x'; drop", action: "1A", user: "-3", from: "2026-13-01", to: "yesterday", page: "0" })).toEqual({
      entity: null, action: null, user: null, from: null, to: null, q: null, page: 1,
    });
    expect(parseAuditParams({ entity: ["Student", "Staff"] }).entity).toBe("Student");
  });
  it("swaps a range typed the wrong way round", () => {
    const q = parseAuditParams({ from: "2026-11-30", to: "2026-11-01" });
    expect([q.from, q.to]).toEqual(["2026-11-01", "2026-11-30"]);
  });
});

describe("auditHref / auditWhere", () => {
  const q = parseAuditParams({ entity: "Student", from: "2026-11-01", q: "7", page: "3" });
  it("keeps the filters, page 1 unless asked", () => {
    expect(auditHref(q)).toBe("/admin/audit-logs?entity=Student&from=2026-11-01&q=7");
    expect(auditHref(q, { page: 4 })).toBe("/admin/audit-logs?entity=Student&from=2026-11-01&q=7&page=4");
    expect(auditHref(parseAuditParams({}))).toBe("/admin/audit-logs");
  });
  it("Dhaka days, inclusive", () => {
    expect(auditWhere(q)).toEqual({ entity: "Student", entityId: "7", createdAt: { gte: new Date("2026-10-31T18:00:00.000Z") } });
    expect(auditWhere(parseAuditParams({ to: "2026-11-30" })).createdAt).toEqual({ lte: new Date("2026-11-30T17:59:59.999Z") });
    expect(auditWhere(parseAuditParams({}))).toEqual({});
  });
});

describe("changeRows", () => {
  it("before → after, field by field", () => {
    expect(changeRows({ roll: 5, section: "A" }, { roll: 7, section: "B" })).toEqual([
      { field: "roll", before: "5", after: "7" },
      { field: "section", before: "A", after: "B" },
    ]);
  });
  it("a new record has only after; a removed value shows null", () => {
    expect(changeRows(null, { title: "নোটিশ", audience: "ALL" })).toEqual([
      { field: "title", before: null, after: "নোটিশ" },
      { field: "audience", before: null, after: "ALL" },
    ]);
    expect(changeRows({ attachment: "a.pdf" }, { attachment: null })).toEqual([{ field: "attachment", before: "a.pdf", after: null }]);
  });
  it("lists, objects, long text", () => {
    expect(showValue(["FRI", "SAT"])).toBe("FRI, SAT");
    expect(showValue({ a: 1 })).toBe('{"a":1}');
    expect(showValue("x".repeat(500))).toHaveLength(200);
    expect(showValue(false)).toBe("false");
  });
  it("something that isn't an object is still shown", () => {
    expect(changeRows(null, "plain")).toEqual([{ field: "—", before: null, after: "plain" }]);
    expect(changeRows(null, null)).toEqual([]);
  });
  it("one line for Excel", () => {
    expect(changeText({ roll: 5 }, { roll: 7, note: "x" })).toBe("roll: 5 → 7; note: x");
  });
});
