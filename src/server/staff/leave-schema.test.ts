import { describe, expect, it } from "vitest";
import { canCancel, cleanLeaveNote, leaveBalances, leaveDays, leaveYear, overQuota, parseLeaveForm, parseLeaveTypeForm, rangesOverlap } from "./leave-schema";

const TODAY = "2026-11-20";

describe("parseLeaveTypeForm", () => {
  it("takes a quota, or none", () => {
    expect(parseLeaveTypeForm({ nameBn: "নৈমিত্তিক", nameEn: "Casual", daysPerYear: "20", sortOrder: "1" })).toEqual({ ok: true, data: { nameBn: "নৈমিত্তিক", nameEn: "Casual", daysPerYear: 20, sortOrder: 1 } });
    expect(parseLeaveTypeForm({ nameBn: "অসুস্থতা", nameEn: "Sick", daysPerYear: "", sortOrder: "" })).toEqual({ ok: true, data: { nameBn: "অসুস্থতা", nameEn: "Sick", daysPerYear: null, sortOrder: 0 } });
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
  it("counts in the year of the first day", () => {
    expect(leaveYear("2026-12-30")).toBe(2026);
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
  it("left never goes below zero", () => {
    expect(leaveBalances([{ id: 1, daysPerYear: 5 }], [{ typeId: 1, status: "APPROVED", days: 7 }])[0].left).toBe(0);
  });
  it("over the quota", () => {
    expect(overQuota(20, 18, 2)).toBe(0);
    expect(overQuota(20, 18, 5)).toBe(3);
    expect(overQuota(null, 100, 5)).toBe(0);
  });
});

describe("cleanLeaveNote", () => {
  it("trims and empties", () => {
    expect(cleanLeaveNote("  ok  then ")).toBe("ok then");
    expect(cleanLeaveNote("   ")).toBeNull();
    expect(cleanLeaveNote("x".repeat(400))).toHaveLength(300);
  });
});
