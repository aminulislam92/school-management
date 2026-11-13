// A pretend bKash for a developer's own computer (never in production): when the school's bKash
// settings are in sandbox mode and the App Key starts with "demo", our server talks to this
// instead of bKash. It answers grant / create / execute / payment status the way bKash does, and
// its "payment page" (/dev/bkash-demo/<paymentID>) lets you press Success, Failure or Cancel —
// so the whole admission fee flow (callback, VERIFIED, the parent's copy, the office's list) can be
// tried before the school has real sandbox keys. Payments live in memory: a restart forgets them.
import "server-only";
import { randomBytes } from "node:crypto";
import type { BkashAccount } from "./bkash";
import type { Fetcher } from "./sslcommerz";

export const isBkashDemo = (a: Pick<BkashAccount, "appKey" | "sandbox">) => process.env.NODE_ENV !== "production" && a.sandbox && a.appKey.startsWith("demo");

type DemoPayment = { invoice: string; amount: string; payer: string; callbackURL: string; state: "created" | "approved" | "cancelled" | "failed" | "completed"; trxID?: string };
// on globalThis: a page and a route handler may be bundled apart in development
const store = ((globalThis as { __bkashDemo?: Map<string, DemoPayment> }).__bkashDemo ??= new Map());

export const demoPayment = (id: string) => store.get(id) ?? null;

/** The demo page's buttons: what the "parent" chose. Returns where bKash would send them back. */
export function answerDemoPayment(id: string, choice: "success" | "failure" | "cancel"): string | null {
  const p = store.get(id);
  if (!p || p.state !== "created") return null;
  p.state = choice === "success" ? "approved" : choice === "cancel" ? "cancelled" : "failed";
  const u = new URL(p.callbackURL);
  u.searchParams.set("paymentID", id);
  u.searchParams.set("status", choice);
  return u.toString();
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

/** Stands in for `fetch` in bkash.ts. */
export const demoFetcher: Fetcher = async (url, init) => {
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, string>;
  const path = new URL(url).pathname;
  if (path.endsWith("/token/grant")) return json({ statusCode: "0000", id_token: `demo-${randomBytes(8).toString("hex")}`, expires_in: 3600 });
  if (path.endsWith("/create")) {
    const id = `DEMO${randomBytes(6).toString("hex").toUpperCase()}`;
    store.set(id, { invoice: body.merchantInvoiceNumber, amount: body.amount, payer: body.payerReference, callbackURL: body.callbackURL, state: "created" });
    const origin = new URL(body.callbackURL).origin; // the school's own address
    return json({ statusCode: "0000", statusMessage: "Successful", paymentID: id, bkashURL: `${origin}/dev/bkash-demo/${id}`, amount: body.amount, merchantInvoiceNumber: body.merchantInvoiceNumber, transactionStatus: "Initiated" });
  }
  const p = store.get(body.paymentID);
  if (!p) return json({ statusCode: "2056", statusMessage: "Invalid Payment State" });
  const done = () => ({ statusCode: "0000", statusMessage: "Successful", paymentID: body.paymentID, trxID: p.trxID, transactionStatus: "Completed", amount: p.amount, currency: "BDT", intent: "sale", merchantInvoiceNumber: p.invoice, customerMsisdn: "01700000000" });
  if (path.endsWith("/execute")) {
    if (p.state === "approved") {
      p.state = "completed";
      p.trxID = `DEMO${randomBytes(4).toString("hex").toUpperCase()}`;
      return json(done());
    }
    if (p.state === "completed") return json({ statusCode: "2062", statusMessage: "The payment has already been completed" });
    return json({ statusCode: "2056", statusMessage: "Invalid Payment State" });
  }
  if (path.endsWith("/payment/status")) {
    if (p.state === "completed") return json(done());
    return json({ statusCode: "0000", paymentID: body.paymentID, transactionStatus: p.state === "created" ? "Initiated" : "Failed", amount: p.amount, merchantInvoiceNumber: p.invoice });
  }
  return json({ statusCode: "9999", statusMessage: "Unknown" });
};
