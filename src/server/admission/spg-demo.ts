// A pretend Sonali Payment Gateway for a developer's own computer (never in production): when the
// school's SPG settings are in test mode and the API user starts with "demo", our server talks to
// this instead of the bank. It answers token / create / verify in the shape spg.ts reads, and its
// "payment page" (/dev/spg-demo/<session>) shows the fee, SPG's charge for the payer, and Success,
// Failure or Cancel — so the whole flow (return, VERIFIED, receipt, the reconcile job) can be
// tried before the bank's test account arrives. Payments live in memory: a restart forgets them.
import "server-only";
import { randomBytes } from "node:crypto";
import type { SpgAccount } from "./spg";
import type { Fetcher } from "./sslcommerz";

export const isSpgDemo = (a: Pick<SpgAccount, "username" | "sandbox">) => process.env.NODE_ENV !== "production" && a.sandbox && a.username.startsWith("demo");

/** What the pretend gateway adds for the payer: 1%, at least ৳5 (the bank's real charge is in its agreement). */
export const demoCharge = (amount: string) => Math.max(5, Math.round(Number(amount) * 100) / 10000).toFixed(2);

type DemoPayment = { invoice: string; amount: string; name: string; returnURL: string; state: "created" | "paid" | "cancelled" | "failed"; trxId?: string };
// on globalThis: a page and a route handler may be bundled apart in development
const store = ((globalThis as { __spgDemo?: Map<string, DemoPayment> }).__spgDemo ??= new Map());

export const demoSpgPayment = (session: string) => store.get(session) ?? null;

/** The demo page's buttons: what the payer chose. Returns where SPG would send them back. */
export function answerDemoSpg(session: string, choice: "success" | "failure" | "cancel"): string | null {
  const p = store.get(session);
  if (!p || p.state !== "created") return null;
  p.state = choice === "success" ? "paid" : choice === "cancel" ? "cancelled" : "failed";
  if (choice === "success") p.trxId = `SPGDEMO${randomBytes(5).toString("hex").toUpperCase()}`;
  const u = new URL(p.returnURL);
  u.searchParams.set("Mode", choice === "success" ? "success" : choice === "cancel" ? "cancel" : "failed");
  return u.toString();
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

/** Stands in for `fetch` in spg.ts. */
export const demoFetcher: Fetcher = async (url, init) => {
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
  const path = new URL(url).pathname;
  if (path.endsWith("/GetAccessToken")) return json({ status: "200", access_token: `demo-${randomBytes(8).toString("hex")}`, expires_in: 1800 });
  if (path.endsWith("/CreatePaymentRequest")) {
    const session = `SPGDEMO${randomBytes(6).toString("hex").toUpperCase()}`;
    const returnURL = String(body.redirectUrl);
    store.set(session, { invoice: String(body.invoiceNo), amount: String(body.amount), name: String(body.applicantName ?? ""), returnURL, state: "created" });
    return json({ Status: "200", session_token: session, RedirectToGateway: `${new URL(returnURL).origin}/dev/spg-demo/${session}` });
  }
  if (path.endsWith("/TransactionVerificationWithToken")) {
    const p = store.get(String(body.session_Token));
    if (!p) return json({ Status: "404", Message: "Not found" });
    const status = p.state === "paid" ? "200" : p.state === "created" ? "pending" : p.state === "cancelled" ? "cancelled" : "failed";
    return json({ TransactionStatus: status, InvoiceNo: p.invoice, RequestAmount: p.amount, Currency: "BDT", ...(p.trxId ? { TransactionId: p.trxId, ChargeAmount: demoCharge(p.amount) } : {}) });
  }
  return json({ Status: "400", Message: "Unknown" });
};
