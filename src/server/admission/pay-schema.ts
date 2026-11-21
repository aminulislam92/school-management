// The application fee (T6.10), with no database: the school's payment settings and the checks
// on what the online gateways (SSLCommerz, bKash, Sonali Payment Gateway) answer. Forms import this; the rules have
// unit tests. A parent pays online through the school's own SSLCommerz store or bKash merchant
// account, or in cash at the office — there is no Send Money / TrxID any more (old TrxIDs still
// waiting can be checked by the office).
import { toEnglishDigits } from "@/lib/bangla";

/** The online ways (their payment rows carry our own id: tranId). */
export const GATEWAY_METHODS = ["SSLCOMMERZ", "BKASH_PGW", "SPG"] as const;
export type GatewayMethod = (typeof GATEWAY_METHODS)[number];
/** Gateways take from ৳10. */
export const GATEWAY_MIN = 10;

const clean = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\s+/g, " ").trim();

// ── The school's settings ──────────────────────────────────────────────

export type PaySettingsInput = {
  instructions: string | null;
  cashEnabled: boolean;
  /** the same ways for monthly and other fees, from the guardian portal */
  feeCashEnabled: boolean; feeSslEnabled: boolean; feeBkashEnabled: boolean; feeSpgEnabled: boolean; feeInstructions: string | null;
  sslEnabled: boolean; sslStoreId: string | null; sslStorePass: string | null; sslSandbox: boolean;
  bkashEnabled: boolean; bkashAppKey: string | null; bkashAppSecret: string | null; bkashUsername: string | null; bkashPassword: string | null; bkashSandbox: boolean;
  spgEnabled: boolean; spgUsername: string | null; spgPassword: string | null; spgAccountNo: string | null; spgSandbox: boolean;
};

/**
 * The settings form. Secrets (the SSLCommerz store password, bKash's app secret and password)
 * are only sent when changed: empty keeps the saved one (`has` says which are saved).
 */
export function parsePaySettings(
  f: FormData,
  has: { sslPass: boolean; bkashSecret: boolean; bkashPassword: boolean; spgPassword?: boolean },
): { ok: true; data: PaySettingsInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const instructions = String(f.get("instructions") ?? "").replace(/\r\n/g, "\n").trim();
  if ([...instructions].length > 1000) errors.instructions = "long";
  const secret = (k: string) => String(f.get(k) ?? "").trim() || null;
  const cashEnabled = f.get("cashEnabled") === "on";
  const feeCashEnabled = f.get("feeCashEnabled") === "on";
  const feeSslEnabled = f.get("feeSslEnabled") === "on";
  const feeBkashEnabled = f.get("feeBkashEnabled") === "on";
  const feeSpgEnabled = f.get("feeSpgEnabled") === "on";
  const feeInstructions = String(f.get("feeInstructions") ?? "").replace(/\r\n/g, "\n").trim();
  if ([...feeInstructions].length > 1000) errors.feeInstructions = "long";

  const sslEnabled = f.get("sslEnabled") === "on";
  const sslStoreId = clean(f.get("sslStoreId")) || null;
  const sslStorePass = secret("sslStorePass");
  const sslSandbox = f.get("sslSandbox") === "on";
  if (sslStoreId && !/^[A-Za-z0-9_-]{3,30}$/.test(sslStoreId)) errors.sslStoreId = "storeId";
  if (sslStorePass && sslStorePass.length > 60) errors.sslStorePass = "long";
  // the store's keys are needed when it is on for either
  const sslUsed = sslEnabled || feeSslEnabled;
  if (sslUsed && !sslStoreId) errors.sslStoreId = "required";
  if (sslUsed && !sslStorePass && !has.sslPass) errors.sslStorePass = "required";

  const bkashEnabled = f.get("bkashEnabled") === "on";
  const bkashAppKey = clean(f.get("bkashAppKey")) || null;
  const bkashUsername = toEnglishDigits(clean(f.get("bkashUsername"))) || null;
  const bkashAppSecret = secret("bkashAppSecret");
  const bkashPassword = secret("bkashPassword");
  const bkashSandbox = f.get("bkashSandbox") === "on";
  if (bkashAppKey && !/^[A-Za-z0-9_-]{6,80}$/.test(bkashAppKey)) errors.bkashAppKey = "appKey";
  if (bkashUsername && !/^[A-Za-z0-9_.@+-]{3,60}$/.test(bkashUsername)) errors.bkashUsername = "username";
  if (bkashAppSecret && bkashAppSecret.length > 100) errors.bkashAppSecret = "long";
  if (bkashPassword && bkashPassword.length > 100) errors.bkashPassword = "long";
  if (bkashEnabled || feeBkashEnabled) {
    if (!bkashAppKey) errors.bkashAppKey = "required";
    if (!bkashUsername) errors.bkashUsername = "required";
    if (!bkashAppSecret && !has.bkashSecret) errors.bkashAppSecret = "required";
    if (!bkashPassword && !has.bkashPassword) errors.bkashPassword = "required";
  }

  // Sonali Payment Gateway: the API user the bank gives the school, and its Sonali account
  const spgEnabled = f.get("spgEnabled") === "on";
  const spgUsername = clean(f.get("spgUsername")) || null;
  const spgPassword = secret("spgPassword");
  const spgAccountNo = toEnglishDigits(clean(f.get("spgAccountNo"))).replace(/[\s-]/g, "") || null;
  const spgSandbox = f.get("spgSandbox") === "on";
  if (spgUsername && !/^[A-Za-z0-9_.@+-]{3,60}$/.test(spgUsername)) errors.spgUsername = "username";
  if (spgPassword && spgPassword.length > 100) errors.spgPassword = "long";
  if (spgAccountNo && !/^\d{10,20}$/.test(spgAccountNo)) errors.spgAccountNo = "accountNo";
  if (spgEnabled || feeSpgEnabled) {
    if (!spgUsername) errors.spgUsername = "required";
    if (!spgPassword && !has.spgPassword) errors.spgPassword = "required";
    if (!spgAccountNo) errors.spgAccountNo = "required";
  }
  // a parent must have some way to pay
  if (!cashEnabled && !sslEnabled && !bkashEnabled && !spgEnabled) errors.ways = "noneOn";
  if (!feeCashEnabled && !feeSslEnabled && !feeBkashEnabled && !feeSpgEnabled) errors.feeWays = "noneOnFee";
  return Object.keys(errors).length
    ? { ok: false, errors }
    : {
        ok: true,
        data: {
          instructions: instructions || null, cashEnabled, feeCashEnabled, feeSslEnabled, feeBkashEnabled, feeSpgEnabled, feeInstructions: feeInstructions || null,
          sslEnabled, sslStoreId, sslStorePass, sslSandbox, bkashEnabled, bkashAppKey, bkashAppSecret, bkashUsername, bkashPassword, bkashSandbox,
          spgEnabled, spgUsername, spgPassword, spgAccountNo, spgSandbox,
        },
      };
}

// ── The gateway's answers ──────────────────────────────────────────────

export const gatewayBase = (sandbox: boolean) => (sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com");

/** The Order Validation API's answer for a payment we started: is the money really there, the right amount? */
export function gatewayPaid(answer: Record<string, unknown>, expect: { tranId: string; amount: string }): boolean {
  const status = String(answer.status ?? "");
  if (status !== "VALID" && status !== "VALIDATED") return false;
  if (String(answer.tran_id ?? "") !== expect.tranId) return false;
  if (String(answer.currency_type ?? answer.currency ?? "BDT") !== "BDT") return false;
  return paisa(answer.currency_amount ?? answer.amount) === paisa(expect.amount);
}

/** Amounts as paisa, so "500", "500.0" and "500.00" match and floats never decide. */
const paisa = (x: unknown) => {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(x ?? "").trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : NaN;
};

/**
 * bKash's execute (or status) answer for a payment we created: completed, ours (the invoice
 * number is our tranId), in taka, for exactly the amount we asked.
 */
export function bkashPaid(answer: Record<string, unknown>, expect: { tranId: string; amount: string }): boolean {
  if (String(answer.transactionStatus ?? "") !== "Completed") return false;
  if (answer.statusCode !== undefined && String(answer.statusCode) !== "0000") return false;
  if (String(answer.merchantInvoiceNumber ?? "") !== expect.tranId) return false;
  if (String(answer.currency ?? "BDT") !== "BDT") return false;
  if (typeof answer.trxID !== "string" || !answer.trxID) return false;
  return paisa(answer.amount) === paisa(expect.amount);
}

/**
 * The Sonali Payment Gateway's verification answer, as spg.ts reads it (the bank's own field names
 * are mapped there): paid, ours (the invoice is our tranId), in taka, for exactly the fee we asked.
 * The gateway's charge is the payer's and is not part of `amount`.
 */
export type SpgAnswer = { status: "PAID" | "PENDING" | "FAILED" | "CANCELLED" | "UNKNOWN"; invoice: string; amount: string; currency: string; trxId: string | null };

export function spgPaid(answer: SpgAnswer, expect: { tranId: string; amount: string }): boolean {
  if (answer.status !== "PAID") return false;
  if (answer.invoice !== expect.tranId) return false;
  if (answer.currency !== "BDT") return false;
  if (!answer.trxId) return false;
  return paisa(answer.amount) === paisa(expect.amount);
}
