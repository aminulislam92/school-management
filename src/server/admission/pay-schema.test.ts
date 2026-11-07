import { describe, expect, it } from "vitest";
import { gatewayPaid, normalizeTrxId, parseManualPayment, parsePaySettings } from "./pay-schema";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("the school's settings", () => {
  it("wallet numbers cleaned; empty ones dropped", () => {
    const r = parsePaySettings(form({ bkashNumber: "০১৭১১-২২৩৩৪৪", bkashKind: "MERCHANT", nagadNumber: "", rocketNumber: "017112233445", instructions: " রেফারেন্সে আবেদন নম্বর \r\n" }), false);
    expect(r).toEqual({
      ok: true,
      data: { bkashNumber: "01711223344", bkashKind: "MERCHANT", nagadNumber: null, nagadKind: null, rocketNumber: "017112233445", rocketKind: "PERSONAL", instructions: "রেফারেন্সে আবেদন নম্বর", sslEnabled: false, sslStoreId: null, sslStorePass: null, sslSandbox: false },
    });
  });
  it("bad numbers and a half-filled gateway are refused", () => {
    expect(parsePaySettings(form({ bkashNumber: "12345", rocketNumber: "01711223344", bkashKind: "BOSS", sslEnabled: "on", sslStoreId: "a b" }), false)).toEqual({
      ok: false, errors: { bkashNumber: "number", bkashKind: "kind", rocketNumber: "number", sslStoreId: "storeId", sslStorePass: "required" },
    });
  });
  it("an empty password keeps the saved one", () => {
    const r = parsePaySettings(form({ sslEnabled: "on", sslStoreId: "abcschool0live", sslSandbox: "on" }), true);
    expect(r.ok && [r.data.sslEnabled, r.data.sslStorePass, r.data.sslSandbox]).toEqual([true, null, true]);
  });
});

describe("a parent's Send Money", () => {
  it("TrxID typed any way", () => {
    expect(normalizeTrxId(" 8n4k 2l9a-p1 ")).toBe("8N4K2L9AP1");
  });
  it("only the school's wallets; the sender's number", () => {
    expect(parseManualPayment(form({ method: "BKASH", trxId: "8n4k2l9ap1", senderPhone: "+8801811000000" }), ["BKASH"])).toEqual({ ok: true, data: { method: "BKASH", trxId: "8N4K2L9AP1", senderPhone: "01811000000" } });
    expect(parseManualPayment(form({ method: "ROCKET", trxId: "123", senderPhone: "1" }), ["BKASH"])).toEqual({ ok: false, errors: { method: "method", trxId: "trxId", senderPhone: "phone" } });
    expect(parseManualPayment(form({ method: "ROCKET", trxId: "1234567890", senderPhone: "017112233445" }), ["ROCKET"]).ok).toBe(true);
  });
});

describe("the gateway's answer", () => {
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
