// The school's own bKash merchant account — bKash Tokenized Checkout (T6.10): get a token, create
// a payment (the parent is sent to bKash's page), then execute it from our server when bKash
// sends the parent back, and ask its status when the answer is unclear. The money goes straight
// to the school's merchant account; we never hold it. `fetcher` is swapped in tests.
// Docs: https://developer.bka.sh (Tokenized Checkout v1.2.0-beta).
import "server-only";
import { demoFetcher, isBkashDemo } from "./bkash-demo";
import type { Fetcher } from "./sslcommerz";

export type BkashAccount = { appKey: string; appSecret: string; username: string; password: string; sandbox: boolean };

export const bkashBase = (sandbox: boolean) =>
  sandbox ? "https://tokenized.sandbox.bka.sh/v1.2.0-beta/tokenized/checkout" : "https://tokenized.pay.bka.sh/v1.2.0-beta/tokenized/checkout";

type Json = Record<string, unknown>;

async function call(url: string, headers: Record<string, string>, body: Json, fetcher: Fetcher): Promise<Json | null> {
  try {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
    return (await res.json()) as Json;
  } catch {
    return null;
  }
}

// One token per account for (a little less than) the hour bKash gives it.
const tokens = new Map<string, { token: string; until: number }>();

/** On a developer's computer, a "demo…" App Key in sandbox mode talks to the pretend bKash (bkash-demo.ts). */
const via = (a: BkashAccount, fetcher: Fetcher) => (isBkashDemo(a) && fetcher === fetch ? demoFetcher : fetcher);

async function grant(a: BkashAccount, fetcher: Fetcher): Promise<string | null> {
  const key = `${a.sandbox}:${a.username}:${a.appKey}`;
  const cached = tokens.get(key);
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await call(`${bkashBase(a.sandbox)}/token/grant`, { username: a.username, password: a.password }, { app_key: a.appKey, app_secret: a.appSecret }, fetcher);
  const token = typeof r?.id_token === "string" ? r.id_token : null;
  if (!token) return null;
  const life = Number(r?.expires_in ?? 3600);
  tokens.set(key, { token, until: Date.now() + Math.max(60, life - 300) * 1000 });
  return token;
}

const auth = (a: BkashAccount, token: string) => ({ Authorization: token, "X-App-Key": a.appKey });

/** Create a payment: bKash's page to send the parent to, and its paymentID — or why not. */
export async function createBkashPayment(
  a: BkashAccount,
  p: { invoice: string; amount: string; payer: string; callbackURL: string },
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; paymentID: string; url: string } | { ok: false; reason: string }> {
  fetcher = via(a, fetcher);
  const token = await grant(a, fetcher);
  if (!token) return { ok: false, reason: "token" };
  const r = await call(`${bkashBase(a.sandbox)}/create`, auth(a, token), {
    mode: "0011", payerReference: p.payer, callbackURL: p.callbackURL, amount: p.amount, currency: "BDT", intent: "sale", merchantInvoiceNumber: p.invoice,
  }, fetcher);
  const pageOk = (u: string) => u.startsWith("https://") || (isBkashDemo(a) && /^http:\/\/[^/]*localhost[:/]/.test(u));
  if (r && r.statusCode === "0000" && typeof r.paymentID === "string" && typeof r.bkashURL === "string" && pageOk(r.bkashURL)) {
    return { ok: true, paymentID: r.paymentID, url: r.bkashURL };
  }
  return { ok: false, reason: String(r?.statusMessage ?? r?.errorMessage ?? "no answer").slice(0, 200) };
}

/** Execute (finish) a payment the parent approved; null when bKash couldn't be asked. */
export async function executeBkashPayment(a: BkashAccount, paymentID: string, fetcher: Fetcher = fetch): Promise<Json | null> {
  fetcher = via(a, fetcher);
  const token = await grant(a, fetcher);
  return token ? call(`${bkashBase(a.sandbox)}/execute`, auth(a, token), { paymentID }, fetcher) : null;
}

/** A payment's status (when execute timed out or was already done). */
export async function queryBkashPayment(a: BkashAccount, paymentID: string, fetcher: Fetcher = fetch): Promise<Json | null> {
  fetcher = via(a, fetcher);
  const token = await grant(a, fetcher);
  return token ? call(`${bkashBase(a.sandbox)}/payment/status`, auth(a, token), { paymentID }, fetcher) : null;
}

/** Tests only: forget the cached tokens. */
export const forgetBkashTokens = () => tokens.clear();
