// npm test — other income and grants (T21.3): the forms and the receipt number.
import { describe, expect, it } from "vitest";
import { incomeReceiptNo, parseGrantForm, parseIncomeForm, type IncomeValues } from "./income-schema";

const T = "2026-12-09";
const v = (x: Partial<IncomeValues> = {}): IncomeValues => ({ date: T, headId: "3", amount: "১০,০০০", method: "BANK", accountId: "", grantId: "7", fromName: "  জনাব  করিম ", fromPhone: "01711-000000", fromAddress: "", note: "", ...x });

describe("parseIncomeForm", () => {
  it("cleans: Bangla digits, spaces, the phone's dashes; empty ids → null", () => {
    expect(parseIncomeForm(v(), T)).toEqual({ ok: true, data: { date: T, headId: 3, amount: "10000.00", method: "BANK", accountId: null, grantId: 7, fromName: "জনাব করিম", fromPhone: "01711000000", fromAddress: null, note: null } });
  });
  it("refuses: no head, zero, an odd method, no name, letters in the phone, a future date", () => {
    expect(parseIncomeForm(v({ headId: "", amount: "0", method: "GOLD", fromName: "x", fromPhone: "abc", date: "2026-12-10" }), T)).toEqual({
      ok: false, errors: { date: "date", headId: "headId", amount: "amount", method: "method", fromName: "fromName", fromPhone: "fromPhone" },
    });
  });
});

describe("receipt numbers and grants", () => {
  it("IN-<year>-<4 digits>", () => {
    expect([incomeReceiptNo("2026", 1), incomeReceiptNo("2026", 123)]).toEqual(["IN-2026-0001", "IN-2026-0123"]);
  });
  it("a grant needs a name", () => {
    expect(parseGrantForm({ title: " লাইব্রেরি ", giver: "", purpose: "" })).toEqual({ ok: true, data: { title: "লাইব্রেরি", giver: null, purpose: null } });
    expect(parseGrantForm({ title: "x", giver: "", purpose: "" })).toEqual({ ok: false, errors: { title: "title" } });
  });
});
