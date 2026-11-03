import { describe, expect, it } from "vitest";
import { daysLate, lateFeeDecision, lateFeeLabel, lateFeeOwed, monthsLate, type LateFeeRule, type LateFeeState } from "./late-fee";

const once: LateFeeRule = { type: "FIXED_ONCE", amount: "100.00", maxAmount: null };
const perDay: LateFeeRule = { type: "PER_DAY", amount: "10.00", maxAmount: "200.00" };
const perMonth: LateFeeRule = { type: "PER_MONTH", amount: "50.00", maxAmount: null };
const DUE = "2026-01-10";

describe("how late", () => {
  it("counts calendar days, across month and year ends", () => {
    expect([daysLate(DUE, "2026-01-10"), daysLate(DUE, "2026-01-11"), daysLate(DUE, "2026-02-10"), daysLate("2025-12-31", "2026-01-01"), daysLate(DUE, "2026-01-05")]).toEqual([0, 1, 31, 1, -5]);
  });

  it("counts started months: 1 from the day after the due date, 2 after a full month", () => {
    expect([monthsLate(DUE, "2026-01-10"), monthsLate(DUE, "2026-01-11"), monthsLate(DUE, "2026-02-10"), monthsLate(DUE, "2026-02-11"), monthsLate(DUE, "2026-04-11")]).toEqual([0, 1, 1, 2, 4]);
    expect([monthsLate("2026-01-31", "2026-02-28"), monthsLate("2026-01-31", "2026-03-01")]).toEqual([1, 2]); // 31 Jan + 1 month = 28 Feb
  });
});

describe("late fee owed", () => {
  it("nothing on or before the due date", () => {
    for (const r of [once, perDay, perMonth]) expect(lateFeeOwed(r, DUE, DUE)).toBe("0.00");
  });

  it("FIXED_ONCE: the amount once, however late; no cap needed", () => {
    expect([lateFeeOwed(once, DUE, "2026-01-11"), lateFeeOwed(once, DUE, "2026-06-30")]).toEqual(["100.00", "100.00"]);
    expect(lateFeeOwed({ ...once, maxAmount: "20.00" }, DUE, "2026-01-11")).toBe("100.00"); // the cap is for growing kinds
  });

  it("PER_DAY: per day late, up to the cap", () => {
    expect([lateFeeOwed(perDay, DUE, "2026-01-11"), lateFeeOwed(perDay, DUE, "2026-01-22"), lateFeeOwed(perDay, DUE, "2026-01-30"), lateFeeOwed(perDay, DUE, "2026-03-01")]).toEqual([
      "10.00", "120.00", "200.00", "200.00",
    ]);
    expect(lateFeeOwed({ ...perDay, maxAmount: null }, DUE, "2026-03-01")).toBe("500.00"); // no cap: 50 days
  });

  it("PER_MONTH: per started month late, up to the cap; exact paisa", () => {
    expect([lateFeeOwed(perMonth, DUE, "2026-01-11"), lateFeeOwed(perMonth, DUE, "2026-02-11"), lateFeeOwed(perMonth, DUE, "2026-05-01")]).toEqual(["50.00", "100.00", "200.00"]);
    expect(lateFeeOwed({ ...perMonth, maxAmount: "120.00" }, DUE, "2026-05-01")).toBe("120.00");
    expect(lateFeeOwed({ type: "PER_DAY", amount: "0.10", maxAmount: null }, DUE, "2026-01-13")).toBe("0.30"); // not 0.30000000000000004
  });
});

describe("what the daily job does with an invoice", () => {
  const s = (over: Partial<LateFeeState> = {}): LateFeeState => ({ dueDate: DUE, feeUnpaid: "500.00", charged: "0.00", waived: false, ...over });

  it("adds the late fee once it is late, then raises the same line day by day", () => {
    expect(lateFeeDecision(perDay, s(), "2026-01-10")).toEqual({ action: "none", why: "notLate" });
    expect(lateFeeDecision(perDay, s(), "2026-01-12")).toEqual({ action: "set", amount: "20.00", change: "20.00" });
    expect(lateFeeDecision(perDay, s({ charged: "20.00" }), "2026-01-13")).toEqual({ action: "set", amount: "30.00", change: "10.00" });
    expect(lateFeeDecision(perDay, s({ charged: "30.00" }), "2026-01-13")).toEqual({ action: "none", why: "same" }); // ran twice today
  });

  it("stops at the cap; FIXED_ONCE is set once", () => {
    expect(lateFeeDecision(perDay, s({ charged: "200.00" }), "2026-03-01")).toEqual({ action: "none", why: "same" });
    expect(lateFeeDecision(once, s(), "2026-01-11")).toEqual({ action: "set", amount: "100.00", change: "100.00" });
    expect(lateFeeDecision(once, s({ charged: "100.00" }), "2026-02-20")).toEqual({ action: "none", why: "same" });
  });

  it("stops once the fee is paid off, or once late fee was waived on the invoice", () => {
    expect(lateFeeDecision(perDay, s({ feeUnpaid: "0.00", charged: "40.00" }), "2026-01-20")).toEqual({ action: "none", why: "paid" });
    expect(lateFeeDecision(perDay, s({ waived: true, charged: "40.00" }), "2026-01-20")).toEqual({ action: "none", why: "waived" });
    // Partly paid: still growing.
    expect(lateFeeDecision(perDay, s({ feeUnpaid: "100.00", charged: "40.00" }), "2026-01-15")).toEqual({ action: "set", amount: "50.00", change: "10.00" });
  });

  it("never lowers the line by itself (e.g. after the rule became cheaper)", () => {
    expect(lateFeeDecision({ ...perDay, amount: "5.00" }, s({ charged: "100.00" }), "2026-01-20")).toEqual({ action: "none", why: "same" });
  });
});

describe("line text", () => {
  it("says how late, in Bangla", () => {
    expect([lateFeeLabel(perDay, DUE, "2026-01-22"), lateFeeLabel(perMonth, DUE, "2026-02-11"), lateFeeLabel(once, DUE, "2026-02-11")]).toEqual([
      "বিলম্ব জরিমানা (১২ দিন)", "বিলম্ব জরিমানা (২ মাস)", "বিলম্ব জরিমানা",
    ]);
  });
});
