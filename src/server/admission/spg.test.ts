import { afterEach, describe, expect, it } from "vitest";
import { createSpgPayment, forgetSpgTokens, readAnswer, spgBase, verifySpgPayment } from "./spg";
import type { Fetcher } from "./sslcommerz";

const A = { username: "abcschool", password: "pw", accountNo: "0200012345678", sandbox: true };
const P = { invoice: "FEE5TAB12", amount: "300.00", date: "2026-11-23", name: "Karim", phone: "01711000077", email: "g@x.test", returnURL: "https://abc.app.com/api/fees/spg/return?t=FEE5TAB12" };

function fake(answers: Record<string, unknown>) {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const fetcher: Fetcher = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: JSON.parse(String(init?.body ?? "{}")) });
    const key = Object.keys(answers).find((k) => path.endsWith(k));
    return new Response(JSON.stringify(key ? answers[key] : {}));
  };
  return { fetcher, calls };
}

afterEach(() => forgetSpgTokens());

describe("SPG client", () => {
  it("token once, then the payment request with the whole fee to the school's account", async () => {
    const f = fake({ GetAccessToken: { access_token: "T1", expires_in: 1800 }, CreatePaymentRequest: { Status: "200", session_token: "S1", RedirectToGateway: "https://spg.example/pay/S1" } });
    expect(await createSpgPayment(A, P, f.fetcher)).toEqual({ ok: true, session: "S1", url: "https://spg.example/pay/S1" });
    expect(await createSpgPayment(A, P, f.fetcher)).toMatchObject({ ok: true });
    expect(f.calls.map((c) => c.path.split("/").pop())).toEqual(["GetAccessToken", "CreatePaymentRequest", "CreatePaymentRequest"]); // the token is kept
    expect(f.calls[1].body).toMatchObject({ invoiceNo: "FEE5TAB12", amount: "300.00", redirectUrl: P.returnURL, CreditInformations: [{ crAccount: "0200012345678", crAmount: "300.00" }] });
  });
  it("no token, a refusal, or a page that isn't https: not started", async () => {
    expect(await createSpgPayment(A, P, fake({ GetAccessToken: { Message: "bad user" } }).fetcher)).toEqual({ ok: false, reason: "token" });
    expect(await createSpgPayment(A, P, fake({ GetAccessToken: { access_token: "T" }, CreatePaymentRequest: { Status: "400", Message: "Invalid account" } }).fetcher)).toEqual({ ok: false, reason: "Invalid account" });
    forgetSpgTokens();
    expect(await createSpgPayment(A, P, fake({ GetAccessToken: { access_token: "T" }, CreatePaymentRequest: { Status: "200", RedirectToGateway: "http://evil.example/x" } }).fetcher)).toMatchObject({ ok: false });
  });
  it("live needs SPG_LIVE_URL; test mode has the bank's UAT", async () => {
    expect(spgBase(true)).toMatch(/^https:\/\//);
    const before = process.env.SPG_LIVE_URL;
    delete process.env.SPG_LIVE_URL;
    expect(await createSpgPayment({ ...A, sandbox: false }, P, fake({}).fetcher)).toEqual({ ok: false, reason: "SPG_LIVE_URL is not set" });
    if (before !== undefined) process.env.SPG_LIVE_URL = before;
  });
  it("the answer in our words: only the transaction's own status counts", () => {
    expect(readAnswer({ TransactionStatus: "200", InvoiceNo: "X", RequestAmount: "300.00", TransactionId: "T9" })).toEqual({ status: "PAID", invoice: "X", amount: "300.00", currency: "BDT", trxId: "T9" });
    expect(readAnswer({ Status: "200", InvoiceNo: "X" }).status).toBe("UNKNOWN"); // the call went fine — says nothing about the money
    expect(readAnswer({ TransactionStatus: "Pending" }).status).toBe("PENDING");
    expect(readAnswer({ TransactionStatus: "Cancelled" }).status).toBe("CANCELLED");
    expect(readAnswer({ TransactionStatus: "Failed" }).status).toBe("FAILED");
  });
  it("verify asks with the session and our invoice; no answer → null", async () => {
    const f = fake({ GetAccessToken: { access_token: "T" }, TransactionVerificationWithToken: { TransactionStatus: "200", InvoiceNo: "FEE5TAB12", RequestAmount: "300.00", TransactionId: "T9" } });
    expect(await verifySpgPayment(A, { session: "S1", invoice: "FEE5TAB12" }, f.fetcher)).toMatchObject({ status: "PAID", trxId: "T9" });
    expect(f.calls[1].body).toMatchObject({ session_Token: "S1", invoiceNo: "FEE5TAB12" });
    forgetSpgTokens();
    const down: Fetcher = async () => { throw new Error("down"); };
    expect(await verifySpgPayment(A, { session: "S1", invoice: "FEE5TAB12" }, down)).toBeNull();
  });
});
