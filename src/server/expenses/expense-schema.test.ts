import { describe, expect, it } from "vitest";
import { parseExpenseForm, type ExpenseValues } from "./expense-schema";

const T = "2026-11-03";
const v = (over: Partial<ExpenseValues> = {}): ExpenseValues => ({ date: T, category: " বিদ্যুৎ   বিল ", description: "", amount: "২৫০০", method: "CASH", voucherNo: " 1234 ", ...over });

describe("expense form", () => {
  it("cleans a good entry (Bangla digits, spaces, empty notes)", () => {
    expect(parseExpenseForm(v(), T)).toEqual({ ok: true, data: { date: T, category: "বিদ্যুৎ বিল", description: null, amount: "2500.00", method: "CASH", voucherNo: "1234" } });
  });

  it("reports every problem at once", () => {
    expect(parseExpenseForm(v({ date: "2026-11-04", category: "x", amount: "0", method: "CHEQUE" }), T)).toEqual({
      ok: false, errors: { date: "date", category: "category", amount: "amount", method: "method" },
    });
    expect(parseExpenseForm(v({ date: "2026-13-01" }), T)).toMatchObject({ ok: false, errors: { date: "date" } });
  });
});
