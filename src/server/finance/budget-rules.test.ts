// npm test — the budget's rules (T21.5): the fiscal year, the share used, the warnings, the form.
import { describe, expect, it } from "vitest";
import { budgetStep, budgetUse, fiscalRange, fiscalYearOf, parseBudgetForm } from "./budget-rules";

describe("fiscal year (July–June)", () => {
  it("named by the year it starts in", () => {
    expect([fiscalYearOf("2026-07-01"), fiscalYearOf("2026-12-09"), fiscalYearOf("2027-06-30"), fiscalYearOf("2027-07-01")]).toEqual([2026, 2026, 2026, 2027]);
    expect(fiscalRange(2026)).toEqual({ first: "2026-07-01", last: "2027-06-30" });
  });
});

describe("budgetUse / budgetStep", () => {
  it("no budget: none; under 90% ok; from 90% warn; over 100% over", () => {
    expect(budgetUse(null, "10.00").level).toBe("none");
    expect(budgetUse("0.00", "10.00").level).toBe("none");
    expect(budgetUse("1000.00", "899.99").level).toBe("ok");
    expect(budgetUse("1000.00", "900.00").level).toBe("warn");
    expect(budgetUse("1000.00", "1000.00").level).toBe("warn");
    expect(budgetUse("1000.00", "1000.01").level).toBe("over");
    expect([budgetStep(0.89), budgetStep(0.9), budgetStep(1), budgetStep(1.2)]).toEqual([null, 90, 90, 100]);
  });
});

describe("parseBudgetForm", () => {
  it("this school's heads only; empty → no budget; Bangla digits; bad amounts named", () => {
    const ok = parseBudgetForm([["b-1", "১২,০০০"], ["b-2", ""], ["b-9", "5"], ["fy", "2026"]], new Set([1, 2]));
    expect(ok).toEqual({ ok: true, data: new Map([[1, "12000.00"], [2, null]]) });
    expect(parseBudgetForm([["b-1", "abc"], ["b-2", "-5"]], new Set([1, 2]))).toEqual({ ok: false, errors: [1, 2] });
  });
});
