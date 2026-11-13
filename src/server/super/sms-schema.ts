// The /super/sms forms, read and checked. No database here (the client form imports the lists).
import { toEnglishDigits } from "@/lib/bangla";

export const PROVIDER_CHOICES = ["generic-http", "dev-log"] as const;
export const DRIVERS = ["MOBILE_GATEWAY", "PROVIDER_API"] as const;

export type ProviderInput = {
  providerKey: (typeof PROVIDER_CHOICES)[number];
  apiUrl: string | null;
  apiKey: string | null; // null = keep the saved one
  senderId: string | null;
  isMasking: boolean;
  successText: string | null;
  costPaisa: number;
};

/** The gateway service's base address: people paste it with or without the API path ("…/3rdparty/v1"). */
export const gatewayBase = (url: string) => url.trim().replace(/\/+$/, "").replace(/\/3rdparty\/v1$/i, "").replace(/\/+$/, "");

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const orNull = (s: string) => (s === "" ? null : s);

/** Taka with up to 2 decimals ("০.২৫", "0.25") → paisa. */
export function takaToPaisa(raw: string): number | null {
  const t = toEnglishDigits(raw).trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function parseProviderForm(f: FormData): { ok: true; data: ProviderInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const key = text(f, "providerKey");
  if (!(PROVIDER_CHOICES as readonly string[]).includes(key)) errors.providerKey = "provider";
  const apiUrl = orNull(text(f, "apiUrl"));
  const apiKey = orNull(text(f, "apiKey"));
  const senderId = orNull(text(f, "senderId"));
  const successText = orNull(text(f, "successText"));
  const costPaisa = takaToPaisa(text(f, "cost") || "0");
  if (costPaisa === null) errors.cost = "cost";
  if (apiKey && apiKey.length > 500) errors.apiKey = "long";
  if (senderId && senderId.length > 30) errors.senderId = "long";
  if (successText && successText.length > 100) errors.successText = "long";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { providerKey: key as ProviderInput["providerKey"], apiUrl, apiKey, senderId, isMasking: f.get("isMasking") === "on", successText, costPaisa: costPaisa! } };
}

export type RoutingInput = { primary: (typeof DRIVERS)[number]; otp: (typeof DRIVERS)[number]; fallback: boolean };

export function parseRoutingForm(f: FormData): RoutingInput | null {
  const primary = text(f, "primary");
  const otp = text(f, "otp");
  if (!(DRIVERS as readonly string[]).includes(primary) || !(DRIVERS as readonly string[]).includes(otp)) return null;
  return { primary: primary as RoutingInput["primary"], otp: otp as RoutingInput["otp"], fallback: f.get("fallback") === "on" };
}

export type GatewayInput = { url: string; user: string | null; password: string | null; signingKey: string | null };

/** The gateway service account. Empty password / signing key = keep the saved ones. */
export function parseGatewayForm(f: FormData): { ok: true; data: GatewayInput } | { ok: false; errors: Record<string, string> } {
  // "https://api.sms-gate.app/3rdparty/v1" (as the app shows it) is saved as its base address
  const url = gatewayBase(text(f, "gatewayUrl")) || "https://api.sms-gate.app";
  const errors: Record<string, string> = {};
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) errors.gatewayUrl = "https";
  } catch {
    errors.gatewayUrl = "url";
  }
  const user = orNull(text(f, "gatewayUser"));
  const password = orNull(text(f, "gatewayPassword"));
  const signingKey = orNull(text(f, "signingKey"));
  if (user && user.length > 100) errors.gatewayUser = "long";
  if (password && password.length > 200) errors.gatewayPassword = "long";
  if (signingKey && signingKey.length > 200) errors.signingKey = "long";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { url, user, password, signingKey } };
}
