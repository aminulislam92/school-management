import { describe, expect, it } from "vitest";
import { canCancel, cleanLeaveNote, daysWithin, effectiveQuota, leaveBalances, leaveDays, leaveRegister, leaveYear, overQuota, parseLeaveForm, parseLeaveTypeForm, rangesOverlap, yearsOf } from "./leave-schema";

const TODAY = "2026-11-20";

describe("parseLeaveTypeForm", () => {
  it("takes a quota, or none", () => {
    expect(parseLeaveTypeForm({ nameBn: "নৈমিত্তিক", nameEn: "Casual", daysPerYear: "20", sortOrder: "1", prorateFirstYear: "on" })).toEqual({ ok: true, data: { nameBn: "নৈমিত্তিক", nameEn: "Casual", daysPerYear: 20, sortOrder: 1, prorateFirstYear: true } });
    expect(parseLeaveTypeForm({ nameBn: "অসুস্থতা", nameEn: "Sick", daysPerYear: "", sortOrder: "" })).toEqual({ ok: true, data: { nameBn: "অসুস্থতা", nameEn: "Sick", daysPerYear: null, sortOrder: 0, prorateFirstYear: false } });
  });
  it("refuses empty names and odd quotas", () => {
    const r = parseLeaveTypeForm({ nameBn: " ", nameEn: "X", daysPerYear: "0", sortOrder: "a" });
    expect(r).toEqual({ ok: false, errors: { nameBn: "name", daysPerYear: "days", sortOrder: "order" } });
    expect(parseLeaveTypeForm({ nameBn: "ক", nameEn: "X", daysPerYear: "400", sortOrder: "" }).ok).toBe(false);
    expect(parseLeaveTypeForm({ nameBn: "ক", nameEn: "X", daysPerYear: "-1", sortOrder: "" }).ok).toBe(false);
  });
});

describe("parseLeaveForm", () => {
  const ok = { typeId: "3", from: "2026-11-24", to: "2026-11-26", reason: "  family   wedding " };
  it("cleans a good request", () => {
    expect(parseLeaveForm(ok, TODAY)).toEqual({ ok: true, data: { typeId: 3, from: "2026-11-24", to: "2026-11-26", reason: "family wedding" } });
  });
  it("an empty 'to' means one day", () => {
    expect(parseLeaveForm({ ...ok, to: "" }, TODAY)).toMatchObject({ ok: true, data: { from: "2026-11-24", to: "2026-11-24" } });
  });
  it("checks every field", () => {
    expect(parseLeaveForm({ typeId: "", from: "2026-02-30", to: "x", reason: "a" }, TODAY)).toEqual({ ok: false, errors: { typeId: "type", from: "date", to: "date", reason: "reason" } });
    expect(parseLeaveForm({ ...ok, to: "2026-11-23" }, TODAY)).toEqual({ ok: false, errors: { to: "beforeFrom" } });
    expect(parseLeaveForm({ ...ok, to: "2027-11-26" }, TODAY)).toEqual({ ok: false, errors: { to: "tooLong" } });
    expect(parseLeaveForm({ ...ok, from: "2028-01-01", to: "2028-01-02" }, TODAY)).toEqual({ ok: false, errors: { from: "tooFar" } });
  });
  it("staff go back at most 30 days; the admin applying for someone further", () => {
    expect(parseLeaveForm({ ...ok, from: "2026-10-21", to: "2026-10-21" }, TODAY).ok).toBe(true);
    expect(parseLeaveForm({ ...ok, from: "2026-10-20", to: "2026-10-20" }, TODAY)).toEqual({ ok: false, errors: { from: "tooOld" } });
    expect(parseLeaveForm({ ...ok, from: "2026-01-05", to: "2026-01-05" }, TODAY, true).ok).toBe(true);
  });
});

describe("counting", () => {
  it("leaves out days off and holidays", () => {
    // 2026-11-20 is a Friday; Friday off, 2026-11-23 a holiday
    const off = new Set(["2026-11-20", "2026-11-23"]);
    expect(leaveDays("2026-11-19", "2026-11-24", off)).toEqual(["2026-11-19", "2026-11-21", "2026-11-22", "2026-11-24"]);
    expect(leaveDays("2026-11-20", "2026-11-20", off)).toEqual([]);
  });
  it("overlap shares a day", () => {
    expect(rangesOverlap({ from: "2026-11-01", to: "2026-11-05" }, { from: "2026-11-05", to: "2026-11-09" })).toBe(true);
    expect(rangesOverlap({ from: "2026-11-01", to: "2026-11-05" }, { from: "2026-11-06", to: "2026-11-09" })).toBe(false);
  });
  it("splits a range by year or month", () => {
    expect(leaveYear("2026-12-30")).toBe(2026);
    expect(yearsOf("2026-12-30", "2027-01-03")).toEqual([2026, 2027]);
    const off = new Set(["2027-01-01"]);
    expect(daysWithin({ from: "2026-12-30", to: "2027-01-03" }, { from: "2026-01-01", to: "2026-12-31" }, off)).toBe(2);
    expect(daysWithin({ from: "2026-12-30", to: "2027-01-03" }, { from: "2027-01-01", to: "2027-12-31" }, off)).toBe(2);
    expect(daysWithin({ from: "2026-03-01", to: "2026-03-05" }, { from: "2026-04-01", to: "2026-04-30" }, off)).toBe(0);
  });
});

describe("cancel", () => {
  it("while waiting, or approved and not started", () => {
    expect(canCancel({ status: "PENDING", from: "2026-11-01" }, TODAY)).toBe(true);
    expect(canCancel({ status: "APPROVED", from: "2026-11-21" }, TODAY)).toBe(true);
    expect(canCancel({ status: "APPROVED", from: TODAY }, TODAY)).toBe(false);
    expect(canCancel({ status: "DECLINED", from: "2026-12-01" }, TODAY)).toBe(false);
    expect(canCancel({ status: "CANCELLED", from: "2026-12-01" }, TODAY)).toBe(false);
  });
});

describe("balances", () => {
  const types = [{ id: 1, daysPerYear: 20 }, { id: 2, daysPerYear: null }];
  it("taken, waiting and left per type", () => {
    const b = leaveBalances(types, [
      { typeId: 1, status: "APPROVED", days: 6 },
      { typeId: 1, status: "APPROVED", days: 2 },
      { typeId: 1, status: "PENDING", days: 3 },
      { typeId: 1, status: "DECLINED", days: 9 },
      { typeId: 2, status: "APPROVED", days: 4 },
      { typeId: 2, status: "CANCELLED", days: 4 },
    ]);
    expect(b).toEqual([
      { typeId: 1, quota: 20, taken: 8, waiting: 3, left: 12 },
      { typeId: 2, quota: null, taken: 4, waiting: 0, left: null },
    ]);
  });
  it("counts the opening as taken", () => {
    expect(leaveBalances([{ id: 1, daysPerYear: 20 }], [{ typeId: 1, status: "APPROVED", days: 2 }], { 1: 5 })[0]).toEqual({ typeId: 1, quota: 20, taken: 7, waiting: 0, left: 13 });
  });
  it("left never goes below zero", () => {
    expect(leaveBalances([{ id: 1, daysPerYear: 5 }], [{ typeId: 1, status: "APPROVED", days: 7 }])[0].left).toBe(0);
  });
  it("over the quota", () => {
    expect(overQuota(20, 18, 2)).toBe(0);
    expect(overQuota(20, 18, 5)).toBe(3);
    expect(overQuota(null, 100, 5)).toBe(0);
  });
});

describe("effectiveQuota", () => {
  it("cuts the joining year to the months left, when the type says so", () => {
    expect(effectiveQuota(20, true, "2026-07-26", 2026)).toBe(10); // Jul–Dec = 6 months
    expect(effectiveQuota(20, true, "2026-01-10", 2026)).toBe(20);
    expect(effectiveQuota(20, true, "2026-12-01", 2026)).toBe(2); // 1.67 → 2
    expect(effectiveQuota(20, true, "2025-07-26", 2026)).toBe(20);
    expect(effectiveQuota(20, true, "2027-02-01", 2026)).toBe(0);
    expect(effectiveQuota(20, false, "2026-07-26", 2026)).toBe(20);
    expect(effectiveQuota(20, true, null, 2026)).toBe(20);
    expect(effectiveQuota(null, true, "2026-07-26", 2026)).toBeNull();
  });
});

describe("leaveRegister", () => {
  // Fridays off in March 2026: 6, 13, 20, 27; 26 March a holiday
  const off = new Set(["2026-03-06", "2026-03-13", "2026-03-20", "2026-03-27", "2026-03-26", "2026-04-03"]);
  const types = [{ id: 1, quota: 20 }, { id: 2, quota: null }];
  const r = leaveRegister(2026, types, { 1: 3 }, [
    { id: 10, typeId: 1, from: "2026-03-30", to: "2026-04-02", by: "Admin" }, // 30, 31 Mar + 1, 2 Apr
    { id: 11, typeId: 1, from: "2026-03-10", to: "2026-03-10", by: "Admin" },
    { id: 12, typeId: 2, from: "2026-03-25", to: "2026-03-27", by: null }, // 25 only (26 holiday, 27 Friday)
  ], off);
  it("starts from the opening", () => {
    expect(r.opening).toEqual([{ typeId: 1, start: 20, taken: 3, left: 17, total: 3 }, { typeId: 2, start: null, taken: 0, left: null, total: 0 }]);
  });
  it("cuts each leave to the month and counts school days", () => {
    const mar = r.months[2];
    expect(mar.lines.map((l) => [l.id, l.from, l.to, l.days])).toEqual([[11, "2026-03-10", "2026-03-10", 1], [12, "2026-03-25", "2026-03-27", 1], [10, "2026-03-30", "2026-03-31", 2]]);
    expect(mar.cells).toEqual([{ typeId: 1, start: 17, taken: 3, left: 14, total: 6 }, { typeId: 2, start: null, taken: 1, left: null, total: 1 }]);
    const apr = r.months[3];
    expect(apr.lines.map((l) => [l.id, l.from, l.to, l.days])).toEqual([[10, "2026-04-01", "2026-04-02", 2]]);
    expect(apr.cells[0]).toEqual({ typeId: 1, start: 14, taken: 2, left: 12, total: 8 });
    expect(r.months[0].lines).toEqual([]);
    expect(r.months[0].cells[0]).toEqual({ typeId: 1, start: 17, taken: 0, left: 17, total: 3 });
  });
  it("totals the year", () => {
    expect(r.total).toEqual([{ typeId: 1, start: 20, taken: 8, left: 12, total: 8 }, { typeId: 2, start: null, taken: 1, left: null, total: 1 }]);
  });
  it("can go below zero (over the quota)", () => {
    const x = leaveRegister(2026, [{ id: 1, quota: 1 }], {}, [{ id: 1, typeId: 1, from: "2026-03-09", to: "2026-03-10", by: null }], off);
    expect(x.total[0].left).toBe(-1);
  });
});

describe("cleanLeaveNote", () => {
  it("trims and empties", () => {
    expect(cleanLeaveNote("  ok  then ")).toBe("ok then");
    expect(cleanLeaveNote("   ")).toBeNull();
    expect(cleanLeaveNote("x".repeat(400))).toHaveLength(300);
  });
});
