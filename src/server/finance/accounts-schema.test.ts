// npm test — cash and bank accounts (T21.2): the forms, a method in one account, the balance sum.
import { describe, expect, it } from "vitest";
import { balanceOf, methodClash, parseAccountForm, parseTransferForm } from "./accounts-schema";

const T = "2026-12-09";
const acc = (v: Partial<Parameters<typeof parseAccountForm>[0]> = {}) =>
  parseAccountForm({ kind: "BANK", name: " সোনালী  ব্যাংক ", bankName: "সোনালী ব্যাংক", branch: "", accountNo: "0123-4567 8901", openingBalance: "১,২০,০০০", openingDate: "2026-07-01", methods: ["BANK", "SPG", "SPG", "HACK"], isActive: true, ...v }, T);

describe("parseAccountForm", () => {
  it("cleans: digits only for the number, Bangla digits for money, known methods once", () => {
    expect(acc()).toEqual({ ok: true, data: { kind: "BANK", name: "সোনালী ব্যাংক", bankName: "সোনালী ব্যাংক", branch: null, accountNo: "012345678901", openingBalance: "120000.00", openingDate: "2026-07-01", methods: ["BANK", "SPG"], isActive: true } });
    expect(acc({ accountNo: "", openingBalance: "" })).toMatchObject({ ok: true, data: { accountNo: null, openingBalance: "0.00" } });
  });
  it("refuses: a short name, letters in the number, a negative balance, a future date, an odd kind", () => {
    expect(acc({ name: "x", accountNo: "12ab", openingBalance: "-5", openingDate: "2026-12-10", kind: "GOLD" })).toEqual({ ok: false, errors: { kind: "kind", name: "name", accountNo: "accountNo", openingBalance: "openingBalance", openingDate: "openingDate" } });
  });
});

describe("methodClash", () => {
  const others = [{ id: 1, isActive: true, methods: ["CASH"] }, { id: 2, isActive: false, methods: ["BANK"] }, { id: 3, isActive: true, methods: ["SPG"] }];
  it("a method on another switched-on account; not itself, not a switched-off one", () => {
    expect(methodClash(["BANK", "SPG"], others, null)).toBe("SPG");
    expect(methodClash(["SPG"], others, 3)).toBeNull();
    expect(methodClash(["BANK"], others, null)).toBeNull();
  });
});

describe("parseTransferForm", () => {
  it("two different accounts, an amount, a day not in the future", () => {
    expect(parseTransferForm({ fromId: "1", toId: "2", amount: "৫০০০", date: T, note: " জমা " }, T)).toEqual({ ok: true, data: { fromId: 1, toId: 2, amount: "5000.00", date: T, note: "জমা" } });
    expect(parseTransferForm({ fromId: "1", toId: "1", amount: "0", date: "2026-12-10", note: "" }, T)).toEqual({ ok: false, errors: { toId: "same", amount: "amount", date: "date" } });
  });
});

describe("balanceOf", () => {
  it("opening + in − out ± transfers, in paisa (no float errors)", () => {
    expect(balanceOf({ opening: "1000.10", feesIn: "0.20", incomeIn: "0.00", expensesOut: "500.05", transfersIn: "0.10", transfersOut: "1000.00" })).toBe("-499.65");
  });
});
