// The school's Sonali Payment Gateway (SPG, Sonali Bank): get a token with the API user the bank
// gave the school, create a payment request (the payer is sent to SPG's page, where the gateway
// adds its own charge for them), and ask SPG itself whether a payment went through. The money
// goes straight to the school's Sonali account; we never hold it. `fetcher` is swapped in tests.
//
// SPG's API document is not public: Sonali Bank sends it to merchants (see docs/spg.md). The
// paths and field names the bank uses are kept in WIRE and in `readAnswer` below — the only
// places to change when the document arrives. Everything else (our tranId as the invoice, a
// payment VERIFIED only by the bank's own answer for the exact amount) does not depend on them.
import "server-only";
import { demoFetcher, isSpgDemo } from "./spg-demo";
import type { SpgAnswer } from "./pay-schema";
import type { Fetcher } from "./sslcommerz";

export type SpgAccount = { username: string; password: string; accountNo: string; sandbox: boolean };

/** The bank's servers: UAT (test) and live. SPG_LIVE_URL comes with the bank's document (.env). */
export const spgBase = (sandbox: boolean) =>
  (sandbox ? process.env.SPG_UAT_URL || "https://spgapiuat.sonalibank.com.bd" : process.env.SPG_LIVE_URL || "").replace(/\/+$/, "");

/** The bank's paths (to check against its document). */
export const WIRE = {
  token: "/api/v2/SpgService/GetAccessToken",
  create: "/api/v2/SpgService/CreatePaymentRequest",
  verify: "/api/v2/SpgService/TransactionVerificationWithToken",
} as const;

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

/** A field under any of the names the bank may use (its document spells them in more than one way). */
const pick = (o: Json | null | undefined, ...keys: string[]) => {
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  return undefined;
};
const text = (v: unknown) => (v === undefined ? "" : String(v));

// One token per account for a little less than its life.
const tokens = new Map<string, { token: string; until: number }>();

/** On a developer's computer, a "demo…" user in test mode talks to the pretend SPG (spg-demo.ts). */
const via = (a: SpgAccount, fetcher: Fetcher) => (isSpgDemo(a) && fetcher === fetch ? demoFetcher : fetcher);
const accessUser = (a: SpgAccount) => ({ userName: a.username, password: a.password });

async function token(a: SpgAccount, base: string, fetcher: Fetcher): Promise<string | null> {
  const key = `${a.sandbox}:${a.username}`;
  const cached = tokens.get(key);
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await call(`${base}${WIRE.token}`, {}, { AccessUser: accessUser(a) }, fetcher);
  const t = text(pick(r, "access_token", "accessToken", "AccessToken", "token"));
  if (!t) return null;
  const life = Number(pick(r, "expires_in", "expiresIn") ?? 1800);
  tokens.set(key, { token: t, until: Date.now() + Math.max(60, life - 120) * 1000 });
  return t;
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

/**
 * Create a payment request: SPG's page to send the payer to, and its session token — or why not.
 * `invoice` is our tranId; `amount` the fee (SPG adds its charge on its own page, for the payer).
 */
export async function createSpgPayment(
  a: SpgAccount,
  p: { invoice: string; amount: string; date: string; name: string; phone: string; email: string; returnURL: string },
  fetcher: Fetcher = fetch,
): Promise<{ ok: true; session: string; url: string } | { ok: false; reason: string }> {
  fetcher = via(a, fetcher);
  const base = isSpgDemo(a) ? "http://spg-demo.local" : spgBase(a.sandbox);
  if (!base) return { ok: false, reason: "SPG_LIVE_URL is not set" };
  const t = await token(a, base, fetcher);
  if (!t) return { ok: false, reason: "token" };
  const r = await call(`${base}${WIRE.create}`, auth(t), {
    AccessUser: accessUser(a),
    invoiceNo: p.invoice,
    invoiceDate: p.date,
    amount: p.amount,
    applicantName: p.name.slice(0, 100),
    applicantContactNo: p.phone,
    email: p.email,
    // one account: all of it to the school's Sonali account
    CreditInformations: [{ slno: "1", crAccount: a.accountNo, crAmount: p.amount, tranMode: "TRN" }],
    redirectUrl: p.returnURL,
  }, fetcher);
  const url = text(pick(r, "RedirectToGateway", "redirectUrl", "redirect_url", "paymentUrl"));
  const session = text(pick(r, "session_token", "sessionToken", "SessionToken")) || p.invoice;
  const okStatus = ["200", "true", "success"].includes(text(pick(r, "Status", "status")).toLowerCase());
  const pageOk = url.startsWith("https://") || (isSpgDemo(a) && /^http:\/\/[^/]*localhost[:/]/.test(url));
  if (r && okStatus && pageOk) return { ok: true, session, url };
  return { ok: false, reason: text(pick(r, "Message", "message", "msg", "errorMessage") ?? "no answer").slice(0, 200) || "no answer" };
}

/** The bank's answer in our words (SpgAnswer); its field names are mapped only here. */
export function readAnswer(r: Json): SpgAnswer {
  // only the transaction's own status decides — never the call's general "Status: 200"
  const raw = text(pick(r, "TransactionStatus", "transactionStatus", "PayStatus", "paymentStatus")).toLowerCase();
  const status: SpgAnswer["status"] =
    ["200", "paid", "success", "successful", "completed", "1"].includes(raw) ? "PAID"
      : ["pending", "initiated", "processing", "5000"].includes(raw) ? "PENDING"
        : ["cancel", "cancelled", "canceled"].includes(raw) ? "CANCELLED"
          : ["failed", "fail", "declined", "rejected", "0"].includes(raw) ? "FAILED"
            : "UNKNOWN";
  return {
    status,
    invoice: text(pick(r, "InvoiceNo", "invoiceNo", "invoice_no", "RefTranNo")),
    // the fee we asked, without the payer's charge
    amount: text(pick(r, "RequestAmount", "requestAmount", "InvoiceAmount", "Amount", "amount")),
    currency: text(pick(r, "Currency", "currency")) || "BDT",
    trxId: text(pick(r, "TransactionId", "transactionId", "TranId", "ScrollNo")) || null,
  };
}

/** Ask SPG what happened to a payment (by its session token and our invoice); null when it couldn't be asked. */
export async function verifySpgPayment(a: SpgAccount, p: { session: string; invoice: string }, fetcher: Fetcher = fetch): Promise<SpgAnswer | null> {
  fetcher = via(a, fetcher);
  const base = isSpgDemo(a) ? "http://spg-demo.local" : spgBase(a.sandbox);
  if (!base) return null;
  const t = await token(a, base, fetcher);
  if (!t) return null;
  const r = await call(`${base}${WIRE.verify}`, auth(t), { AccessUser: accessUser(a), session_Token: p.session, invoiceNo: p.invoice }, fetcher);
  return r ? readAnswer(r) : null;
}

/** Tests only: forget the cached tokens. */
export const forgetSpgTokens = () => tokens.clear();
