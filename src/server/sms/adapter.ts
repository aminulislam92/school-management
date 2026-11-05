// The SMS sending interface (US-8.3). Two kinds of driver sit behind it:
//   PROVIDER_API    a Bangladeshi bulk-SMS company's HTTP API — the server PUSHES each message
//                   (one ProviderAdapter per company knows its request and reply format, T5.3)
//   MOBILE_GATEWAY  the school's Android phone — the phone PULLS queued messages and reports
//                   back (T5.6), so "sending" here only hands the message to that phone
// The queue runner (T5.4) picks the drivers in order (`driverOrder`) and treats them all the
// same way. Pure here: no database, no network; the drivers that talk to the world come later.
import type { SmsDriver as SmsDriverKind, SmsPurpose } from "@prisma/client";

export type { SmsDriverKind };

export type OutgoingSms = { id: number; to: string; body: string; parts: number; purpose: SmsPurpose };

export type SendResult =
  | { ok: true; status: "SENT" | "DELIVERED" | "HANDED_TO_DEVICE"; externalId: string | null }
  | { ok: false; error: string; retry: boolean }; // retry: false = this number / message will never work (try no other driver)

export interface SmsDriver {
  readonly kind: SmsDriverKind;
  /** Can it send right now? (provider configured and switched on; a gateway phone online) */
  ready(): Promise<boolean>;
  send(msg: OutgoingSms): Promise<SendResult>;
}

// ── One provider company's HTTP format (T5.3) ─────────────────────────────────

export type ProviderConfig = { apiUrl: string | null; apiKey: string; senderId: string | null; isMasking: boolean };
export type HttpRequest = { url: string; method: "GET" | "POST"; headers: Record<string, string>; body?: string };

export interface ProviderAdapter {
  readonly key: string; // stored in SmsProviderConfig.providerKey
  readonly name: string; // shown in settings
  readonly defaultUrl: string;
  /** The request that sends one message. Pure: easy to test without the network. */
  buildRequest(cfg: ProviderConfig, msg: OutgoingSms): HttpRequest;
  /** Read the company's reply. */
  parseResponse(status: number, text: string): SendResult;
}

// ── Which driver, in which order ──────────────────────────────────────────────

export type DriverSettings = { primary: SmsDriverKind; fallback: boolean; otp: SmsDriverKind };
const OTHER: Record<SmsDriverKind, SmsDriverKind> = { PROVIDER_API: "MOBILE_GATEWAY", MOBILE_GATEWAY: "PROVIDER_API" };

/**
 * The drivers to try for one message: OTPs use the OTP driver (the fastest, most reliable one,
 * set in settings), everything else the primary; then the other one if fallback is on.
 */
export function driverOrder(s: DriverSettings, purpose: SmsPurpose): SmsDriverKind[] {
  const first = purpose === "OTP" ? s.otp : s.primary;
  return s.fallback ? [first, OTHER[first]] : [first];
}

/**
 * Credits: a message through the provider API costs one credit per part; through the school's
 * own phone it costs none (US-8.2). Unknown yet (queued for either) → counted as the API.
 */
export const creditsFor = (parts: number, driver: SmsDriverKind | null) => (driver === "MOBILE_GATEWAY" ? 0 : parts);

/** After this many failed attempts a message is FAILED for good. */
export const MAX_ATTEMPTS = 3;
/** Wait before the next attempt: 1, 5, then 15 minutes. */
export const retryDelayMinutes = (attempts: number) => [1, 5, 15][Math.min(Math.max(attempts, 1), 3) - 1];
