// The application fee (T6.10), with no database: the school's payment settings, what a parent
// sends after a Send Money (TrxID and the number it came from), and the checks on what the
// online gateway (SSLCommerz) answers. Forms import this; the rules have unit tests.
import type { AdmissionPayMethod } from "@prisma/client";
import { normalizeBdPhone, toEnglishDigits } from "@/lib/bangla";

/** The wallets a parent can Send Money to (the school sets its numbers). */
export const MANUAL_METHODS = ["BKASH", "NAGAD", "ROCKET"] as const satisfies readonly AdmissionPayMethod[];
export type ManualMethod = (typeof MANUAL_METHODS)[number];
export const WALLET_KINDS = ["PERSONAL", "AGENT", "MERCHANT"] as const;
/** Payment tries per application (a typo, a wrong number …) before the parent must call the school. */
export const MAX_PAY_TRIES = 5;
/** SSLCommerz takes from ৳10. */
export const GATEWAY_MIN = 10;

const clean = (v: FormDataEntryValue | null) => String(v ?? "").replace(/\s+/g, " ").trim();

// ── The school's settings ──────────────────────────────────────────────

export type PaySettingsInput = {
  bkashNumber: string | null; bkashKind: string | null;
  nagadNumber: string | null; nagadKind: string | null;
  rocketNumber: string | null; rocketKind: string | null;
  instructions: string | null;
  sslEnabled: boolean; sslStoreId: string | null; sslStorePass: string | null; sslSandbox: boolean;
};

/**
 * The settings form. A wallet number is a Bangladeshi mobile (Rocket numbers have one more
 * digit: 01XXXXXXXXXX). The store password is only sent when changed: empty keeps the old one
 * (`hasPass` says whether one is saved).
 */
export function parsePaySettings(f: FormData, hasPass: boolean): { ok: true; data: PaySettingsInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const wallet = (m: "bkash" | "nagad" | "rocket") => {
    const raw = toEnglishDigits(clean(f.get(`${m}Number`))).replace(/[\s-]/g, "");
    const kind = clean(f.get(`${m}Kind`)) || "PERSONAL";
    if (raw === "") return { number: null, kind: null };
    const number = m === "rocket" ? (/^01\d{10}$/.test(raw) ? raw : null) : normalizeBdPhone(raw);
    if (!number) errors[`${m}Number`] = "number";
    if (!(WALLET_KINDS as readonly string[]).includes(kind)) errors[`${m}Kind`] = "kind";
    return { number, kind };
  };
  const b = wallet("bkash");
  const n = wallet("nagad");
  const r = wallet("rocket");
  const instructions = String(f.get("instructions") ?? "").replace(/\r\n/g, "\n").trim();
  if ([...instructions].length > 1000) errors.instructions = "long";
  const sslEnabled = f.get("sslEnabled") === "on";
  const sslStoreId = clean(f.get("sslStoreId")) || null;
  const sslStorePass = String(f.get("sslStorePass") ?? "").trim() || null;
  const sslSandbox = f.get("sslSandbox") === "on";
  if (sslStoreId && !/^[A-Za-z0-9_-]{3,30}$/.test(sslStoreId)) errors.sslStoreId = "storeId";
  if (sslStorePass && sslStorePass.length > 60) errors.sslStorePass = "long";
  if (sslEnabled && !sslStoreId) errors.sslStoreId = "required";
  if (sslEnabled && !sslStorePass && !hasPass) errors.sslStorePass = "required";
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, data: { bkashNumber: b.number, bkashKind: b.kind, nagadNumber: n.number, nagadKind: n.kind, rocketNumber: r.number, rocketKind: r.kind, instructions: instructions || null, sslEnabled, sslStoreId, sslStorePass, sslSandbox } };
}

// ── A parent's Send Money ──────────────────────────────────────────────

/** "8n4k 2l9a p1" → "8N4K2L9AP1": TrxIDs are letters and digits (bKash 10, Nagad 8, Rocket 10 …). */
export const normalizeTrxId = (v: string) => toEnglishDigits(v).replace(/[\s-]/g, "").toUpperCase();

export type ManualPayInput = { method: ManualMethod; trxId: string; senderPhone: string };
export function parseManualPayment(f: FormData, offered: readonly ManualMethod[]): { ok: true; data: ManualPayInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const method = clean(f.get("method")) as ManualMethod;
  if (!offered.includes(method)) errors.method = "method";
  const trxId = normalizeTrxId(String(f.get("trxId") ?? ""));
  if (!/^[A-Z0-9]{6,20}$/.test(trxId)) errors.trxId = "trxId";
  const raw = toEnglishDigits(clean(f.get("senderPhone"))).replace(/[\s-]/g, "");
  const senderPhone = method === "ROCKET" && /^01\d{10}$/.test(raw) ? raw : normalizeBdPhone(raw);
  if (!senderPhone) errors.senderPhone = "phone";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data: { method, trxId, senderPhone: senderPhone! } };
}

// ── The gateway's answers ──────────────────────────────────────────────

export const gatewayBase = (sandbox: boolean) => (sandbox ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com");

/** The Order Validation API's answer for a payment we started: is the money really there, the right amount? */
export function gatewayPaid(answer: Record<string, unknown>, expect: { tranId: string; amount: string }): boolean {
  const status = String(answer.status ?? "");
  if (status !== "VALID" && status !== "VALIDATED") return false;
  if (String(answer.tran_id ?? "") !== expect.tranId) return false;
  if (String(answer.currency_type ?? answer.currency ?? "BDT") !== "BDT") return false;
  // amounts as paisa, so "500" and "500.00" match and floats never decide
  const paisa = (x: unknown) => {
    const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(x ?? "").trim());
    return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : NaN;
  };
  return paisa(answer.currency_amount ?? answer.amount) === paisa(expect.amount);
}
