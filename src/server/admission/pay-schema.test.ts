import { describe, expect, it } from "vitest";
import { bkashPaid, gatewayPaid, parsePaySettings } from "./pay-schema";

// fees in the portal: cash at the office unless a test says otherwise
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ feeCashEnabled: "on", ...o })) if (v !== "") f.set(k, v);
  return f;
};
const NONE = { sslPass: false, bkashSecret: false, bkashPassword: false };

describe("the school's settings", () => {
  it("both gateways, and the note for parents", () => {
    const r = parsePaySettings(form({
      instructions: " অফিস খোলা সকাল ৯টা–১টা \r\n", sslEnabled: "on", sslStoreId: "abcschool0live", sslStorePass: "pw",
      bkashEnabled: "on", bkashAppKey: "4f6o0cjiki2rfm34kfdadl1eqq", bkashAppSecret: "secret", bkashUsername: "০১৭৭০৬১৮৫৬৭", bkashPassword: "pass", bkashSandbox: "on",
    }), NONE);
    expect(r).toEqual({
      ok: true,
      data: {
        instructions: "অফিস খোলা সকাল ৯টা–১টা", cashEnabled: false, feeCashEnabled: true, feeSslEnabled: false, feeBkashEnabled: false, feeInstructions: null, sslEnabled: true, sslStoreId: "abcschool0live", sslStorePass: "pw", sslSandbox: false,
        bkashEnabled: true, bkashAppKey: "4f6o0cjiki2rfm34kfdadl1eqq", bkashAppSecret: "secret", bkashUsername: "01770618567", bkashPassword: "pass", bkashSandbox: true,
      },
    });
  });
  it("a half-filled gateway is refused", () => {
    expect(parsePaySettings(form({ sslEnabled: "on", sslStoreId: "a b", bkashEnabled: "on", bkashAppKey: "x y" }), NONE)).toEqual({
      ok: false,
      errors: { sslStoreId: "storeId", sslStorePass: "required", bkashAppKey: "appKey", bkashUsername: "required", bkashAppSecret: "required", bkashPassword: "required" },
    });
  });
  it("cash on or off; at least one way must be on", () => {
    const cashOnly = parsePaySettings(form({ cashEnabled: "on", instructions: "অফিসে" }), NONE);
    expect(cashOnly.ok && [cashOnly.data.cashEnabled, cashOnly.data.sslEnabled, cashOnly.data.bkashEnabled]).toEqual([true, false, false]);
    expect(parsePaySettings(form({ instructions: "x" }), NONE)).toEqual({ ok: false, errors: { ways: "noneOn" } });
  });
  it("fees in the portal: their own switches; a gateway on only for fees still needs its keys", () => {
    expect(parsePaySettings(form({ cashEnabled: "on", feeCashEnabled: "" }), NONE)).toEqual({ ok: false, errors: { feeWays: "noneOnFee" } });
    expect(parsePaySettings(form({ cashEnabled: "on", feeBkashEnabled: "on" }), NONE)).toEqual({
      ok: false, errors: { bkashAppKey: "required", bkashUsername: "required", bkashAppSecret: "required", bkashPassword: "required" },
    });
    const r = parsePaySettings(form({ cashEnabled: "on", feeCashEnabled: "", feeSslEnabled: "on", sslStoreId: "abcschool0live", sslStorePass: "pw", feeInstructions: " ১০ তারিখের মধ্যে " }), NONE);
    expect(r.ok && [r.data.sslEnabled, r.data.feeSslEnabled, r.data.feeCashEnabled, r.data.feeInstructions]).toEqual([false, true, false, "১০ তারিখের মধ্যে"]);
  });
  it("empty secrets keep the saved ones", () => {
    const r = parsePaySettings(form({ sslEnabled: "on", sslStoreId: "abcschool0live", bkashEnabled: "on", bkashAppKey: "appkey123", bkashUsername: "01770618567" }), { sslPass: true, bkashSecret: true, bkashPassword: true });
    expect(r.ok && [r.data.sslStorePass, r.data.bkashAppSecret, r.data.bkashPassword]).toEqual([null, null, null]);
  });
});

describe("SSLCommerz's answer", () => {
  const expect_ = { tranId: "ADM1TABC", amount: "500.00" };
  it("valid, ours, the full amount in taka", () => {
    expect(gatewayPaid({ status: "VALID", tran_id: "ADM1TABC", amount: "500", currency_type: "BDT", currency_amount: "500.00" }, expect_)).toBe(true);
    expect(gatewayPaid({ status: "VALIDATED", tran_id: "ADM1TABC", amount: "500.00" }, expect_)).toBe(true);
  });
  it("anything else is not paid", () => {
    expect(gatewayPaid({ status: "INVALID_TRANSACTION", tran_id: "ADM1TABC", amount: "500" }, expect_)).toBe(false);
    expect(gatewayPaid({ status: "VALID", tran_id: "OTHER", amount: "500" }, expect_)).toBe(false);
    expect(gatewayPaid({ status: "VALID", tran_id: "ADM1TABC", amount: "50" }, expect_)).toBe(false);
    expect(gatewayPaid({ status: "VALID", tran_id: "ADM1TABC", currency_type: "USD", currency_amount: "500" }, expect_)).toBe(false);
  });
});

describe("bKash's answer", () => {
  const expect_ = { tranId: "ADM1TABC", amount: "500.00" };
  const ok = { statusCode: "0000", transactionStatus: "Completed", trxID: "9A1B2C3D4E", amount: "500", currency: "BDT", merchantInvoiceNumber: "ADM1TABC" };
  it("completed, our invoice, the full amount", () => {
    expect(bkashPaid(ok, expect_)).toBe(true);
    expect(bkashPaid({ ...ok, statusCode: undefined }, expect_)).toBe(true); // the status query has no statusCode sometimes
  });
  it("anything else is not paid", () => {
    expect(bkashPaid({ ...ok, transactionStatus: "Initiated" }, expect_)).toBe(false);
    expect(bkashPaid({ ...ok, statusCode: "2056" }, expect_)).toBe(false);
    expect(bkashPaid({ ...ok, merchantInvoiceNumber: "OTHER" }, expect_)).toBe(false);
    expect(bkashPaid({ ...ok, amount: "499.99" }, expect_)).toBe(false);
    expect(bkashPaid({ ...ok, trxID: "" }, expect_)).toBe(false);
  });
});
