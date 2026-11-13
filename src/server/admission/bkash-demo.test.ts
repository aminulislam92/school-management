import { afterEach, describe, expect, it, vi } from "vitest";
import { createBkashPayment, executeBkashPayment, forgetBkashTokens, queryBkashPayment } from "./bkash";
import { answerDemoPayment, demoPayment, isBkashDemo } from "./bkash-demo";
import { bkashPaid } from "./pay-schema";

const demo = { appKey: "demoAppKey123456", appSecret: "x", username: "u", password: "p", sandbox: true };
const pay = { invoice: "ADM-1-ABC", amount: "300.00", payer: "01711000000", callbackURL: "http://demo.localhost:3000/api/admission/bkash/callback" };

afterEach(() => {
  vi.unstubAllEnvs();
  forgetBkashTokens();
});

describe("pretend bKash (development)", () => {
  it("only for a 'demo…' App Key in sandbox, never in production", () => {
    expect(isBkashDemo(demo)).toBe(true);
    expect(isBkashDemo({ ...demo, sandbox: false })).toBe(false);
    expect(isBkashDemo({ ...demo, appKey: "4f6o0cjiki2rfm34" })).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(isBkashDemo(demo)).toBe(false);
  });

  it("success: the page sends the parent back, execute says Completed for our invoice and amount", async () => {
    const c = await createBkashPayment(demo, pay);
    if (!c.ok) throw new Error(c.reason);
    expect(c.url).toBe(`http://demo.localhost:3000/dev/bkash-demo/${c.paymentID}`);
    expect(answerDemoPayment(c.paymentID, "success")).toBe(`${pay.callbackURL}?paymentID=${c.paymentID}&status=success`);
    expect(answerDemoPayment(c.paymentID, "success")).toBeNull(); // pressed once
    const done = await executeBkashPayment(demo, c.paymentID);
    expect(bkashPaid(done!, { tranId: pay.invoice, amount: pay.amount })).toBe(true);
    expect(bkashPaid((await queryBkashPayment(demo, c.paymentID))!, { tranId: pay.invoice, amount: pay.amount })).toBe(true);
    expect(bkashPaid(done!, { tranId: pay.invoice, amount: "301.00" })).toBe(false);
  });

  it("cancel or failure: never Completed", async () => {
    for (const choice of ["cancel", "failure"] as const) {
      const c = await createBkashPayment(demo, pay);
      if (!c.ok) throw new Error(c.reason);
      answerDemoPayment(c.paymentID, choice);
      expect(bkashPaid((await executeBkashPayment(demo, c.paymentID))!, { tranId: pay.invoice, amount: pay.amount })).toBe(false);
      expect(demoPayment(c.paymentID)?.state).toBe(choice === "cancel" ? "cancelled" : "failed");
    }
  });
});
